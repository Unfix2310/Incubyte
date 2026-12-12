import fs from 'node:fs';

const msgFile = process.argv[2];
if (!msgFile) {
  console.error('Usage: validate-commit-msg.mjs <commit-msg-file>');
  process.exit(1);
}

const raw = fs.readFileSync(msgFile, 'utf8');
const lines = raw.split(/\r?\n/).filter((line) => !line.startsWith('#'));

const subject = (lines[0] ?? '').trim();
if (!subject) {
  console.error('Commit message subject cannot be empty.');
  process.exit(1);
}

if (!subject.startsWith('Merge ')) {
  const conventionalRe = /^(test|feat|fix|refactor|chore|docs|style)(\([a-z0-9-]+\))?: .{1,}$/;
  if (!conventionalRe.test(subject)) {
    console.error(
      `Invalid commit subject: "${subject}". Expected "type(scope): subject" with type in test|feat|fix|refactor|chore|docs|style.`,
    );
    process.exit(1);
  }
  if (subject.length > 72) {
    console.error(`Commit subject exceeds 72 characters (${subject.length}): "${subject}".`);
    process.exit(1);
  }
}

const trailerRe = /^Co-authored-by: [^\s<>@][^<>@\r\n]*$/;
for (let i = 0; i < lines.length; i += 1) {
  const line = lines[i] ?? '';
  if (/^co-authored-by:/i.test(line)) {
    if (!trailerRe.test(line)) {
      console.error(
        `Malformed Co-authored-by trailer on line ${i + 1}: "${line}". Expected "Co-authored-by: Antigravity (Gemini)" without an email address.`,
      );
      process.exit(1);
    }
    const prev = lines[i - 1] ?? '';
    if (i > 0 && prev.trim() !== '' && !/^co-authored-by:/i.test(prev)) {
      console.error('Co-authored-by trailer must be preceded by a blank line.');
      process.exit(1);
    }
  }
}
