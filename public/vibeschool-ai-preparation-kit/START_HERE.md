# VibeSchool • Free AI Preparation Kit

Prepare a lesson with any AI assistant. No coding or paid AI API is required by this kit.

## 1. Prepare
Attach AI_INSTRUCTIONS.md, LESSON_PLAN_TEMPLATE.md, VIBESCHOOL_LESSON_SCHEMA.json, PRESENTATION_TEMPLATE.json, TEACHING_TOOLS_REFERENCE.md and SAMPLE_COMPLETE_LESSON.json to your preferred AI. Tell it what you want to teach, who is learning, and how much time you have. You can provide your own notes or source material.

## 2. Review
Ask the AI for a Markdown lesson plan first. Check accuracy, examples, timing and difficulty. Request changes before asking it to generate the presentation JSON.

## 3. Generate
Ask for a single valid JSON file in the exact format shown in PRESENTATION_TEMPLATE.json. Save the file as a .json file. Do not save the surrounding chat or Markdown code fences.

## 4. Import
Use an available VibeSchool portable-presentation import control. When the VibeStudio preparation integration is released, its intended journey is paste/upload → preview → edit → save → reopen → present. This kit does not itself install that integration. If your Studio does not yet expose an import control, retain the JSON for the release; do not paste it into the whiteboard or overwrite another lesson.

## 5. Teach
Review every slide and native model before teaching. Keep answer keys and teaching prompts in presenter notes. Saving a file locally is not the same as saving a permanent VibeSchool lesson. Check the Studio save acknowledgment and reopen the lesson before relying on it in class.

## Compatibility
The kit targets the existing `vibeschool-slides` version 1 protocol inspected at repository commit `ba22e6b3feb5713ed64161dc470f67fe83de0e85`. It documents format compatibility, not a certified V3 UI or live-class acceptance. The current importer enforces technical budgets; split larger lessons into separate presentations. Future multimedia, HTML simulations, automated teaching, narration and timeline fields are not part of this v1 format.

Presenter notes are excluded from the canonical public slide projection; a JSON file containing notes is itself private. Do not distribute that file to learners unless the notes are intentionally shared or removed.
