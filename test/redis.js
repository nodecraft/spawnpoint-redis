'use strict';

/* eslint-disable node/no-missing-require -- These built-ins are missing from eslint-plugin-node's module list. */
const assert = require('node:assert/strict');
const {afterEach, beforeEach, describe, it} = require('node:test');
/* eslint-enable node/no-missing-require */
const Redis = require('ioredis');
const {ReplyError} = require('redis-errors');
const Spawnpoint = require('spawnpoint');

describe('spawnpoint-redis', () => {
	let app;
	let logs;

	beforeEach(() => {
		app = new Spawnpoint();
		logs = [];
		for(const level of ['info', 'warn', 'error', 'debug']){
			app[level] = (message) => {
				logs.push([level, message]);
				return app;
			};
		}

		app.config.plugins = [require.resolve('../spawnpoint-redis.js')];
		app.loadPlugins();
		app.loadErrorMap();
		logs.length = 0;

		// Exercise the real client without opening a connection to a Redis server.
		app.config.redis = {lazyConnect: true, db: 3, keyPrefix: 'example:'};
		app.plugins.redis.exports(app);
	});

	afterEach(() => {
		app.redis.disconnect();
	});

	it('mounts an ioredis client with the application configuration', () => {
		assert.ok(app.redis instanceof Redis);
		assert.equal(app.redis.status, 'wait');
		assert.equal(app.redis.options.db, 3);
		assert.equal(app.redis.options.keyPrefix, 'example:');
	});

	it('registers Redis reply errors with Spawnpoint', () => {
		assert.equal(app.errorMaps['redis.reply_error'], ReplyError);
	});

	it('announces readiness once and warns on every reconnect attempt', () => {
		app.redis.emit('ready');
		app.redis.emit('reconnecting');
		app.redis.emit('reconnecting');
		app.redis.emit('ready');
		assert.deepEqual(logs, [
			['info', 'Connected to Redis server.'],
			['warn', 'Attempting to reconnect to Redis server.'],
			['warn', 'Attempting to reconnect to Redis server.'],
		]);
	});

	it('logs the error and passes the original exception to debug', () => {
		const error = new Error('connection failed');
		app.redis.emit('error', error);
		assert.equal(logs[1][1], error);
		assert.deepEqual(logs, [
			['error', 'Redis error occurred'],
			['debug', error],
		]);
	});
});
