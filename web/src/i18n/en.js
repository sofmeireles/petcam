// English — the source language. Every key used in the app must exist here (it's also the
// fallback for any key another locale is missing).

export default {
  "nav.today": "TODAY",
  "nav.history": "HISTORY",
  "nav.live": "LIVE",

  "common.loading": "Loading…",
  "common.retry": "Try again",
  "config.error": "Can't reach the petcam server.",
  "common.back": "Back",
  "common.saving": "saving…",
  "common.notePlaceholder": "note (optional)",

  "date.weekdays": ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"],
  "date.weekdayInitials": ["S", "M", "T", "W", "T", "F", "S"],
  "date.months": ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"],

  "status.offline": "Can't reach the server.",
  "status.stale": "meal data is out of date",
  "status.cameraDown": "camera/Frigate unreachable",

  "today.title": "TODAY",

  "live.title": "LIVE",
  "live.badge": "LIVE",
  "live.alt": "Live view of the feeder",
  "live.unavailable": "The camera isn't available right now.",
  "live.reconnecting": "reconnecting…",
  "live.overlay": "show bowl zones and detections",
  "live.openCameraApp": "Open in the {app} app ↗",

  "today.error": "Couldn't load today's meals.",

  "history.title": "HISTORY",
  "history.todayChip": "TODAY",
  "history.jumpTo": "Jump to a day…",
  "history.error": "Couldn't load the history.",
  "history.loadMore": "Load more",

  "week.title": "THIS WEEK",
  "week.legend.both": "both ate",
  "week.legend.one": "only one",
  "week.legend.missed": "missed",
  "week.legend.unknown": "no data",

  "meal.badge.both": "BOTH ATE!",
  "meal.badge.one": "ONLY {name} ATE",
  "meal.badge.missed": "MISSED",
  "meal.badge.checking": "CHECKING…",
  "meal.badge.unknown": "NO DATA",
  "meal.missedTitle": "NOBODY SHOWED UP!",
  "meal.pending": "It's not time yet.",
  "meal.noData": "No data for this meal yet.",

  "cat.notYet": "hasn't eaten yet",
  "cat.swapped": "swapped! ate from the {bowl}",
  "cat.usual": "{bowl} · their usual",

  "bowl.left_bowl": "left bowl",
  "bowl.right_bowl": "right bowl",
  "bowl.unknown": "unidentified bowl",

  "detail.error": "Couldn't load this meal.",
  "detail.notFound": "Meal not found.",
  "detail.overridden": "corrected by hand",
  "detail.revert": "revert",
  "detail.editOverride": "edit correction",
  "detail.startOverride": "not quite right? correct it by hand",
  "detail.catAte": "{name} ate",
  "detail.saveOverride": "save correction",
  "detail.cancel": "cancel",
  "detail.downloadPhotos": "↓ Download {name}'s photos",
  "detail.mediaExpired": "Video no longer available — recordings are only kept for {days} days.",
  "detail.unidentifiedPhotos": "photos with no identified cat",
  "detail.allEvents": "all events in this window ({count}) · to check by eye whether detection failed",
  "detail.eventCat": "{name} ({confidence}%)",
  "detail.eventUnidentified": "unidentified cat",

  "photo.alt": "photo · {name}",
  "photo.altUnidentified": "photo · unidentified cat",

  "lightbox.close": "Close",
  "lightbox.meta": "{zone} · {duration}s · confidence {confidence}% · mode {mode}",
  "lightbox.noZone": "no zone",
  "lightbox.downloadPhoto": "↓ Download photo",
  "lightbox.downloadClip": "↓ Download clip",

  "settings.title": "Settings",
  "settings.schedule.title": "Meal times",
  "settings.schedule.loadError": "Couldn't load the meal times: {error}",
  "settings.schedule.remove": "Remove meal time",
  "settings.schedule.temporary": "temporary only",
  "settings.schedule.until": "to",
  "settings.schedule.add": "+ add meal time",
  "settings.schedule.save": "save",
  "settings.push.title": "Notifications",
  "settings.push.unsupported": "Your browser doesn't support push notifications.",
  "settings.push.checking": "Checking…",
  "settings.push.description": "You'll get an alert when a meal isn't detected.",
  "settings.push.on": "notifications on",
  "settings.push.off": "notifications off",
  "settings.language.title": "Language",

  "push.error.permissionDenied": "notification permission denied",
  "push.error.noVapidKey": "the server doesn't have a VAPID key configured yet",
  "push.error.noServiceWorker": "no service worker registered (push only works in the built app)",
};
