# The `webpush` gem (1.1.0, the latest release) mutates OpenSSL::PKey::EC objects after
# construction, which OpenSSL 3 forbids ("pkeys are immutable on OpenSSL 3.0"), so every
# push send fails on this app's Ruby. Three call sites are patched below to build keys
# without mutating them:
#
#   1. VapidKey#initialize            — EC.generate instead of EC.new(...).generate_key
#   2. VapidKey#public_key=/private_key= — rebuild the key from DER instead of assigning
#   3. Encryption.encrypt's ephemeral key — EC.generate again; the rest is upstream verbatim
#
# VapidKey#from_pem/#to_pem are left unpatched (unused here). Delete this file once a webpush
# release fixes it upstream.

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

    # Built fresh from the stored key material and memoized until a setter changes it.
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
      # Upstream's implementation except for the ephemeral key construction.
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
