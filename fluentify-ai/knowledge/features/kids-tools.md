# Kids Tools

```json
{
  "feature_id": "kids-tools",
  "name": "Kids Tools",
  "category": "learning",
  "description": "Five child tools: daily five-word review, sentence builder, say-the-word, story maker, and parent progress report.",
  "target_users": ["kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Kids Home", "Tools", "Tool panel"],
  "capabilities": ["Daily five-word review with picture and audio", "Sentence builder with Persian hint", "Say-the-word speech practice", "Story maker", "Persian parent progress report with print/certificate"],
  "user_inputs": ["Tap words/options", "Arrange sentence tiles", "Speak a word", "Choose story pieces", "Open parent report"],
  "outputs": ["Review feedback", "Sentence correctness", "Speech feedback", "Story creation", "Progress report/stars/badges/certificate"],
  "related_features": ["kids-mode", "kids-games", "review", "speaking", "vocabulary"],
  "limitations": ["Kids only", "Summary/report content depends on local kids progress", "Print uses the browser/WebView print dialog", "Speech/say-the-word needs microphone/recognizer support"],
  "source_files": ["web/app/kids-tools.js", "kids.json", "web/app/main-mid.js", "server/views/page.html"]
}
```

## 1. Overview

Kids Tools are the child support activities in `web/app/kids-tools.js`: Daily review (`krpanel`), Sentence builder (`sbpanel`), Say the word (`ksaypanel`), Story maker (`kspanel`), and Parent report (`kppanel`).

## 2. Purpose

They give children short, playful practice and give a parent/guardian a simple Persian progress report.

## 3. Target Users

Kids only. The tools are loaded lazily by `loadKidsTools()` and their panel hooks only open when `Experience.kids()`.

## 4. Navigation

From the kids home (`kpanel`) and the kids account/tools area, children open the tool panels. Tools have no header tiles; `Panels` maps them with `TILES` null. Panels: `#krpanel` Daily review, `#sbpanel` Sentence builder, `#ksaypanel` Say the word, `#kspanel` Story maker, `#kppanel` Parent report.

## 5. How It Works

`KidsProgress` stores words learned, daily activity, total seconds, review words/day, stories, badges, and stars in localStorage, with a save hook. `KidsTools` builds each tool UI from `kids.json` and the progress store:

- **Review:** picks five words for the day, shows picture + audio, and records the completed set.
- **Sentence builder:** shows shuffled tiles and a Persian hint; the child arranges the sentence.
- **Say the word:** presents a word with audio, records the child's voice with `MediaRecorder`, and lets the child play it back; it does not transcribe or score the recording.
- **Story maker:** lets the child assemble/read a simple story from kid content and counts created stories.
- **Parent report:** renders a Persian progress report with activity, words, stars/badges, and a printable certificate (browser print).

## 6. Available Capabilities

- Daily five-word review list tied to the day.
- Drag/tap sentence construction with correctness feedback.
- Say-the-word recording, playback, and audio modeling.
- Story maker progress counting.
- Parent report with printing and certificate overlay.
- Kid progress persists words, days, time, stories, badges, and review history.

## 7. User Inputs

- Open each tool from kid home/tools.
- Tap/arrange/type letters, speak, choose story content, tap print.

## 8. Outputs

- Tool feedback and completion.
- Progress updates (stars, words, stories, time, badges).
- Printable parent report/certificate.

## 9. Access Requirements

Kids mode only; no Premium gate. Available offline from bundled content. Say the word needs microphone access and `MediaRecorder`; Fluenty speech input in kids mode uses the same tinyasr English recognizer as the adult app.

## 10. Related Features

Kids Mode, Kids Games, Review, Speaking, Vocabulary, Progress Tracking, Account.

## 11. Limitations

- Not available to adults.
- Parent report reflects local kids progress; it is not a teacher assessment.
- Story maker and review use the small `kids.json` set.
- Say the word cannot record without microphone access and `MediaRecorder`; playback needs audio output. Print depends on the platform print dialog.
- No dedicated server-side parent account or report sharing.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/kids-tools.js` (`KidsProgress`, `KidsTools`, `review`, `sentence`, `say`, `parent`, `story`)
- `kids.json`
- `web/app/main-mid.js` (`PANEL_ON_OPEN.krpanel`, `sbpanel`, `ksaypanel`, `kspanel`, `kppanel`, `loadKidsTools`)
- `server/views/page.html` (`#krpanel`, `#sbpanel`, `#ksaypanel`, `#kspanel`, `#kppanel`)
