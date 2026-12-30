import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChannel } from '../src/colorChannel.js';

const readColor = (saved, fallback) => saved.split(',').map(part => parseChannel(part, fallback));

test('pure red text color keeps its zero channels', () => {
    assert.deepEqual(readColor('255,0,0', 255), [255, 0, 0]);
});

test('pure black background keeps its zero channels', () => {
    assert.deepEqual(readColor('0,0,0', 40), [0, 0, 0]);
});

test('the neighbouring step 1 stays 1', () => {
    assert.deepEqual(readColor('255,1,1', 255), [255, 1, 1]);
});

test('a missing or unreadable channel uses the default', () => {
    assert.equal(parseChannel(undefined, 255), 255);
    assert.equal(parseChannel('', 40), 40);
    assert.equal(parseChannel('abc', 40), 40);
});
