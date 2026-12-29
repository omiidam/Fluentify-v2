# Sentence Analyzer

```json
{
  "feature_id": "sentence-analyzer",
  "name": "Sentence Analyzer",
  "category": "learning",
  "description": "A local NLP tool that analyzes an English sentence for parts of speech, grammar structure chips, and teaching notes.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Analyze"],
  "capabilities": ["Type or choose an example sentence", "Analyze grammar with the bundled NLP engine", "Open the matching grammar structure", "See a kid-friendly analysis in kids mode"],
  "user_inputs": ["One English sentence", "Select an example", "Tap a grammar structure chip"],
  "outputs": ["Token/part-of-speech and structure analysis", "Grammar teaching notes", "Link to Grammar panel lesson"],
  "related_features": ["grammar", "ai-assistant", "writing", "exercises"],
  "limitations": ["Uses a local heuristic NLP model, not a full parser; some complex sentences may be limited", "Requires NLP asset files", "Not an essay grading tool"],
  "source_files": ["server/views/page.html", "web/app/main-late.js", "nlp/fluentify-nlp.js", "web/app/main-mid.js", "web/app/main-core.js"]
}
```

## 1. Overview

Sentence Analyzer is the `npanel` section ("Sentence analyzer — تحلیل جمله"), opened by the header `Analyze` tile (`#ntoggle`). It uses the bundled local NLP engine (`nlp/fluentify-nlp.js`) and the `Analyser` module in `main-late.js`.

## 2. Purpose

It helps learners understand how an English sentence is built: parts of speech, grammar structures, and links to the matching grammar lesson.

## 3. Target Users

Both Adults and Kids. Kids get a kid-oriented rendering through `Kids.analysisHtml` when present.

## 4. Navigation

Header tile `Analyze` (`#ntoggle`) opens `#npanel`. The panel has an input field `#ninput`, an `Analyze` button `#ngo`, example buttons `#nexamples`, and result area `#nresult`. Opening runs `Analyser.mount()` for adults or `Kids.analyze()` for kids. Chat can also open it by name ("analyzer", "تحلیل جمله", etc.).

## 5. How It Works

The page accepts one English sentence, loads the local NLP file lazily, calls `NLP.analyze`, and renders token-level information and grammar structure tags. A structure chip can open the corresponding Grammar panel lesson (`Grammar.openFor`). The same renderer serves chat analysis bubbles and the panel. Examples are curated from easiest to harder; the panel avoids an empty first view by offering examples and starter analyses.

## 6. Available Capabilities

- Analyze one English sentence locally.
- Show token/part-of-speech details and grammar structure chips.
- Open matching Grammar lessons from structure chips.
- Curated examples and easy starter sentences.
- Chat integration for grammar-check-style requests and "Analyze" panel opening (navigation by name does not consume chat tokens).

## 7. User Inputs

- Enter a sentence and press Analyze.
- Choose an example/starter.
- Tap a structure chip to open a grammar lesson.

## 8. Outputs

- Sentence analysis block with word/token details.
- Grammar structure labels and short readout.
- Grammar panel link.

## 9. Access Requirements

Free and Premium adult accounts and kids; no premium gate. It works locally/offline once the NLP asset is bundled.

## 10. Related Features

Grammar, AI assistant, Writing/Level check feedback, Practice drills.

## 11. Limitations

- It is a local rule/heuristic analyzer, not an AI grammar grader; accuracy varies on complex or ungrammatical sentences.
- No multi-sentence/essay analysis in the panel.
- The NLP file (~3.5 MB) is part of the app bundle and must load on first use.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `nlp/fluentify-nlp.js`
- `web/app/main-late.js` (`NLP`, `Analyser`, `renderAnalysis`, `SECTIONS.analyser`)
- `web/app/main-mid.js` (chat analysis and panel hook)
- `server/views/page.html` (`#npanel`)
