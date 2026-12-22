// Tests for crew/config/opencode/opencode.json: the 128K window for the local
// Qwen model (providers -> ollama -> models -> qwen4:35b-a3b -> limit), the
// automatic compaction settings, that the worker agent's model matches the
// configured provider/model, and that only Ollama is allowed. node:test and
// node:assert/strict only; the config is read from disk, no network, no CLI.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const configPath = path.resolve(import.meta.dirname, '..', 'crew', 'config', 'opencode', 'opencode.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

test('the local model declares a 128K context and input limit', () => {
  const model = config.providers?.ollama?.models?.['qwen4:35b-a3b'];
  assert.ok(model, 'providers.ollama.models["qwen4:35b-a3b"] must exist');
  assert.equal(model.limit?.context, 131072);
  assert.equal(model.limit?.input, 131072);
});

test('automatic compaction keeps a 20% buffer and 20000 tokens', () => {
  assert.equal(config.compaction?.auto, true);
  assert.equal(config.compaction?.buffer, '20%');
  assert.equal(config.compaction?.keep?.tokens, 20000);
});

test('the worker agent uses the configured ollama model', () => {
  const worker = config.agents?.worker;
  assert.ok(worker, 'agents.worker must exist');
  const [providerID, ...rest] = String(worker.model).split('/');
  const modelID = rest.join('/');
  assert.equal(providerID, 'ollama');
  assert.equal(modelID, 'qwen4:35b-a3b');
  // The agent's model reference resolves to the configured provider and model.
  assert.ok(
    config.providers?.[providerID]?.models?.[modelID],
    `providers.${providerID}.models["${modelID}"] must exist`,
  );
});

test('only the ollama provider is allowed', () => {
  const policies = config.policies ?? [];
  const providerPolicies = policies.filter((p) => p.action === 'provider.use');
  const denyAll = providerPolicies.findIndex((p) => p.effect === 'deny' && p.resource === '*');
  const allowed = providerPolicies.filter((p) => p.effect === 'allow').map((p) => p.resource);
  assert.notEqual(denyAll, -1, 'a deny-all provider rule must exist');
  assert.deepEqual(allowed, ['ollama'], 'ollama must be the only allowed provider');
  // The deny-all rule must come before the allow rule, or it would be ignored.
  const allowOllama = providerPolicies.findIndex((p) => p.effect === 'allow' && p.resource === 'ollama');
  assert.ok(denyAll < allowOllama, 'the deny-all rule must precede the ollama allow rule');
});