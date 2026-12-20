import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'),
) as {
  entities: {
    UserAccount: { required: string[]; properties: Record<string, { maxLength?: number; pattern?: string; enum?: string[] }> };
    ChatThread: { required: string[]; properties: Record<string, { maxLength?: number; pattern?: string }> };
    ChatMessage: { required: string[]; properties: Record<string, { maxLength?: number; enum?: string[] }> };
  };
  firestore: Record<string, unknown>;
};

const rulesSource = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

test('Dirty Dozen security rule invariants are enforced in firestore.rules and blueprint', () => {
  // 1. Default deny catch-all at top of match /databases/{database}/documents
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

  // 2. Verified email & owner checks on mutations
  assert.match(rulesSource, /function isVerifiedOwner\(userId\)/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);

  // 3. No blanket isSignedIn() reads on /users
  assert.doesNotMatch(rulesSource, /allow\s+(?:read|get|list)\s*:\s*if\s+isSignedIn\(\)\s*;/);

  // 4. Parent Master Gate exists/existsAfter on threads & messages
  assert.match(rulesSource, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);
  assert.match(
    rulesSource,
    /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/threads\/\$\(threadId\)\)/,
  );

  // 5. Blueprint limits match rule limits
  assert.equal(blueprint.entities.UserAccount.properties.displayName.maxLength, 64);
  assert.match(rulesSource, /data\.displayName\.size\(\) <= 64/);

  assert.equal(blueprint.entities.ChatThread.properties.title.maxLength, 120);
  assert.match(rulesSource, /data\.title\.size\(\) <= 120/);

  assert.equal(blueprint.entities.ChatMessage.properties.content.maxLength, 20000);
  assert.match(rulesSource, /data\.content\.size\(\) <= 20000/);

  // 6. Strict key allowlists and server timestamp checks present
  assert.match(rulesSource, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesSource, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);

  // 7. chatModel enum and helioVoiceSpeed bounds in blueprint match firestore.rules
  assert.deepEqual(blueprint.entities.UserAccount.properties.chatModel?.enum, [
    'default',
    'muse-spark-1.3',
  ]);
  assert.match(rulesSource, /data\.chatModel in \['default', 'muse-spark-1\.3'\]/);
  assert.equal((blueprint.entities.UserAccount.properties as Record<string, { type?: string }>).helioVoiceSpeed?.type, 'integer');
  assert.match(rulesSource, /data\.helioVoiceSpeed >= 35 && data\.helioVoiceSpeed <= 75/);
});
