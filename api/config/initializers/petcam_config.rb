# Fail at boot, with a clear message, on a broken config/petcam.yml.
Rails.application.config.after_initialize { PetcamConfig.settings }
