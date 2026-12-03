# petcam API

Rails 8 API-only app with no database: all state lives in small JSON files under `/data`
(see `app/models/`). It serves meal history to the PWA, stores the feeding schedule, manual
corrections and push subscriptions, and sends missed-meal push notifications.

See the [root README](../README.md) for the architecture and deployment.

## Development

Requires the Ruby version in `.ruby-version`.

```bash
bundle install
bin/rails test
bin/rubocop
bin/brakeman
```

The JSON file locations come from environment variables (`MEAL_HISTORY_JSON`,
`SCHEDULE_JSON`, `OVERRIDES_JSON`, `PUSH_SUBSCRIPTIONS_JSON`); `docker-compose.yml` sets them
for production, and the tests point them at a temp directory.
