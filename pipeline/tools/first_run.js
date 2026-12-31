// Runs when a Claude Code session starts in this repository. Says how to set up if that has not happened yet.
const fs = require('fs');
const path = require('path');

const root = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..');
if (!fs.existsSync(path.join(root, 'my-data', 'settings.json'))) {
  console.log(JSON.stringify({
    systemMessage: 'The job pipeline is not set up yet. Type /setup to answer a few questions and connect your sheet.',
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: 'The job pipeline is not set up yet (my-data/settings.json is missing). ' +
        'If the person asks about jobs, CVs or the tracking sheet, run the setup skill first.',
    },
  }));
}
