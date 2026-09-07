# Compatibility patch: the `webpush` gem (1.1.0 — the latest release; checked
# `gem list -r webpush --all`, no newer fix exists) constructs and mutates
# OpenSSL::PKey::EC objects in a way OpenSSL 3.0 no longer allows —
# "pkeys are immutable on OpenSSL 3.0" (OpenSSL::PKey::PKeyError). Confirmed reproducible on
# this app's own Ruby (3.4.10, see api/.ruby-version / api/Dockerfile's `ruby:$RUBY_VERSION-slim`
# base), which bundles openssl gem 3.0 — this breaks in the real deployed container, every time,
# not just in some edge case.
#
# Three call sites are affected, all patched below:
#   1. Webpush::VapidKey#initialize (used by every one of .generate_key/.from_keys/.from_pem) —
#      `OpenSSL::PKey::EC.new(...).generate_key`, the exact pattern OpenSSL 3 forbids.
#   2. Its public_key=/private_key= setters (used by .from_keys, so this hits on EVERY push
#      send, not just one-time key generation — Api::Internal::NotificationsController rebuilds
#      a VapidKey from the stored VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY env vars on every call) —
#      same forbidden mutate-in-place pattern.
#   3. Webpush::Encryption.encrypt's per-message ephemeral ECDH key — identical pattern again.
#
# The fix in all three cases: never mutate an OpenSSL::PKey::EC after construction.
#   - Fresh keys (VapidKey#initialize, the encryption module's ephemeral key) use the modern,
#     OpenSSL-3-safe OpenSSL::PKey::EC.generate(group) instead of .new(group).generate_key.
#   - Reconstructing a key from stored raw private/public bytes (VapidKey's setters, needed to
#     turn VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY back into a signable key on every send) hand-builds
#     the SEC1 ECPrivateKey DER structure and reads it via OpenSSL::PKey.read, instead of
#     assigning into an existing object.
# Verified end-to-end before writing this patch: generate -> extract raw bytes -> rebuild ->
# JWT sign/verify round-trips correctly, and Encryption.encrypt produces valid ciphertext.
#
# Webpush::VapidKey#from_pem and #to_pem are NOT patched — neither is used anywhere in this
# app (VAPID keys are stored as base64 strings in env vars, not PEM files) — so they're left as
# upstream ships them, still broken if anyone reaches for them later.
#
# Safe to delete once a webpush release fixes this upstream — check its CHANGELOG before removing.

require "webpush"

module Webpush
  class VapidKey
    GROUP_NAME = "prime256v1"

    def initialize
      generated = OpenSSL::PKey::EC.generate(GROUP_NAME)
      @private_key_bn = generated.private_key
      @public_key_point = generated.public_key
    end

    def public_key=(key)
      @public_key_point = OpenSSL::PKey::EC::Point.new(group, to_big_num(key))
      @curve = nil
    end

    def private_key=(key)
      @private_key_bn = to_big_num(key)
      @curve = nil
    end

    # An OpenSSL::PKey::EC built fresh from @private_key_bn/@public_key_point, memoized until
    # either setter above changes them — never mutated in place (see file comment for why).
    def curve
      @curve ||= build_curve
    end

    def group
      @group ||= OpenSSL::PKey::EC::Group.new(GROUP_NAME)
    end

    private

    def build_curve
      der = OpenSSL::ASN1::Sequence.new([
        OpenSSL::ASN1::Integer.new(1),
        OpenSSL::ASN1::OctetString.new(@private_key_bn.to_s(2)),
        OpenSSL::ASN1::ASN1Data.new([ OpenSSL::ASN1::ObjectId.new(GROUP_NAME) ], 0, :CONTEXT_SPECIFIC),
        OpenSSL::ASN1::ASN1Data.new([ OpenSSL::ASN1::BitString.new(@public_key_point.to_bn.to_s(2)) ], 1, :CONTEXT_SPECIFIC)
      ]).to_der
      OpenSSL::PKey.read(der)
    end
  end

  module Encryption
    class << self
      # Identical to the original Webpush::Encryption.encrypt (see the gem source) except the
      # ephemeral server key's construction — 2 broken lines replaced with 1 working line, see
      # file comment above. Everything else (HKDF derivation, AES-128-GCM encryption, header
      # packing) is unchanged from upstream; the private helpers it calls (encrypt_payload,
      # convert16bit, assert_arguments) are still the originals, untouched by this patch.
      def encrypt(message, p256dh, auth)
        assert_arguments(message, p256dh, auth)

        group_name = VapidKey::GROUP_NAME
        salt = Random.new.bytes(16)

        server = OpenSSL::PKey::EC.generate(group_name) # was: .new(...).generate_key — broken on OpenSSL 3
        server_public_key_bn = server.public_key.to_bn

        group = OpenSSL::PKey::EC::Group.new(group_name)
        client_public_key_bn = OpenSSL::BN.new(Webpush.decode64(p256dh), 2)
        client_public_key = OpenSSL::PKey::EC::Point.new(group, client_public_key_bn)

        shared_secret = server.dh_compute_key(client_public_key)

        client_auth_token = Webpush.decode64(auth)

        info = "WebPush: info\0" + client_public_key_bn.to_s(2) + server_public_key_bn.to_s(2)
        content_encryption_key_info = "Content-Encoding: aes128gcm\0"
        nonce_info = "Content-Encoding: nonce\0"

        prk = HKDF.new(shared_secret, salt: client_auth_token, algorithm: "SHA256", info: info).next_bytes(32)
        content_encryption_key = HKDF.new(prk, salt: salt, info: content_encryption_key_info).next_bytes(16)
        nonce = HKDF.new(prk, salt: salt, info: nonce_info).next_bytes(12)

        ciphertext = encrypt_payload(message, content_encryption_key, nonce)

        serverkey16bn = convert16bit(server_public_key_bn)
        rs = ciphertext.bytesize
        raise ArgumentError, "encrypted payload is too big" if rs > 4096

        aes128gcmheader = salt.to_s + [ rs ].pack("N*") + [ serverkey16bn.bytesize ].pack("C*") + serverkey16bn
        aes128gcmheader + ciphertext
      end
    end
  end
end
