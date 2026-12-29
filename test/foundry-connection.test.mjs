import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorldLogin, worldUrl } from "../scripts/foundry-connection.mjs";

const config = () => ({
  FVTT_WORLD_URL: "https://example.org/game",
  FVTT_USER_ID: "test-user",
  FVTT_PASSWORD: "dummy-value"
});

test("missing settings stop the script before browser launch", () => {
  for (const key of Object.keys(config())) {
    const env = config();
    delete env[key];
    assert.throws(() => createWorldLogin(env), new RegExp(key));
  }
});

test("allow HTTPS or loopback only, with no URL secrets", () => {
  for (const url of ["not a URL", "ftp://localhost", "http://example.org/game",
    "http://localhost.example.org", "https://a:b@example.org", "https://example.org/game?auth=x",
    "https://example.org/game#token"]) {
    assert.throws(() => worldUrl({ FVTT_WORLD_URL: url }), /FVTT_WORLD_URL/);
  }
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    assert.equal(worldUrl({ FVTT_WORLD_URL: "http://" + host + "/game" }).hostname, host);
  }
});

test("do not send credentials after a cross-origin redirect", async () => {
  const login = createWorldLogin(config());
  const page = { goto: async () => {}, url: () => "https://other.example.org/join" };
  await assert.rejects(login(page), /different origin/);
});

test("credentials leave the environment, support a second login and skip an active session", async () => {
  const env = config();
  const login = createWorldLogin(env);
  assert.equal(env.FVTT_PASSWORD, undefined);
  assert.equal(env.FVTT_USER_ID, undefined);
  let joins = 0;
  let route = "join";
  const page = {
    goto: async (url) => assert.equal(url, config().FVTT_WORLD_URL),
    url: () => "https://example.org/" + route,
    waitForSelector: async () => {},
    evaluate: async (_, args) => {
      assert.equal(args.password, config().FVTT_PASSWORD);
      assert.equal(args.userId, config().FVTT_USER_ID);
      joins++;
    },
    waitForFunction: async () => {}
  };
  await login(page);
  await login(page);
  route = "game";
  await login(page);
  assert.equal(joins, 2);
});
