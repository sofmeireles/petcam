# Cat identities and bowl zones as the classifier names them.
# Keep in sync with scripts/meal_report.py (EXPECTED_CAT) and web/src/cats.js.
module CatConstants
  CATS = [ "black", "orange/white" ].freeze
  BOWLS = [ "left_bowl", "right_bowl" ].freeze

  # Which cat is trained to eat from which bowl, to flag mismatches.
  EXPECTED_CAT = {
    "left_bowl" => "orange/white",
    "right_bowl" => "black"
  }.freeze
end
