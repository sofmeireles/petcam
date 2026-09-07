# Shared enums for cat identities and bowl zones, mirroring scripts/meal_report.py's own
# CATS/LEFT_BOWL/RIGHT_BOWL/EXPECTED_CAT constants and web/src/cats.js's CATS on the frontend.
# Centralized here rather than hardcoded again in every new controller that needs to validate
# a submitted cat/bowl value (OverridesController today).
module CatConstants
  CATS = [ "black", "orange/white" ].freeze
  BOWLS = [ "left_bowl", "right_bowl" ].freeze

  # The trained pattern — same mapping as meal_report.py's EXPECTED_CAT — used to derive
  # `mismatch` for a manually-entered diner the same way the auto classifier does.
  EXPECTED_CAT = {
    "left_bowl" => "orange/white",
    "right_bowl" => "black"
  }.freeze
end
