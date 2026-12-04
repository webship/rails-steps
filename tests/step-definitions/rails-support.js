'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions (only hooks: one that notes every request a page sends, one that
// keeps secrets out of webship-js's list of the browser's errors, and one that undoes what a scenario made). It holds
// what the steps share, and what a project can require for steps of its own: the settings (worldParameters.webApp),
// the app's console (bin/rails runner -, the Ruby read on its input), the users and records a scenario made (removed
// at its end), the mail catcher's messages, and the browser errors the app logs at known moments.
//
// A secret is never shown: not a password, not a session cookie's value, not the app's secret_key_base, not a
// password-reset token (in a link's path, /passwords/<token>/edit, or anywhere else). A password a scenario makes lives
// in memory for that scenario; the user is removed at its end. Secrets reach the app's console on its input, inside
// the Ruby it runs, never on a command line.

const crypto = require('crypto');
const { spawn } = require('child_process');
const { Before, After, AfterStep } = require('@cucumber/cucumber');
// Playwright as webship-js has it (the pack adds no copy of its own).
const { request: playwrightRequest } = require(require.resolve('playwright', { paths: [require.resolve('webship-js/package.json')] }));
const webship = require('webship-js/tests/step-definitions/webship');

// The scenario that runs now: a failure's whole text (with the page's address webship-js adds, "Page: …") is masked
// with its secrets.
let current = null;

/** webship-js's failure, its whole message masked: the page's address may be a reset link. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) e.message = hide(current, e.message);
  return e;
}

/** webship-js's friendly error, its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) e.message = hide(current, e.message);
  return e;
}

// The budgets of the waits (milliseconds): each is a ceiling, not a pause.
const WAIT = { element: 15000, mail: 20000, console: 60000 };

/** The settings of the pack, `worldParameters.webApp` in cucumber.js: `console` (a command, as words), `mailUrl`, `secretKeyBase`. */
function settings(world) {
  const own = (world.parameters && world.parameters.webApp) || {};
  return { console: own.console || [], mailUrl: String(own.mailUrl || '').replace(/\/+$/, ''), secretKeyBase: own.secretKeyBase || '' };
}

/** The app's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const url = (world.parameters && world.parameters.launchUrl) || world.launchUrl || '';
  if (!url) throw friendly({ message: 'No launch URL is set, so the web application has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(url).replace(/\/+$/, '');
}

/** Every secret taken out of a text: passwords, cookie values, secret_key_base, reset tokens and links. */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  const secrets = [
    settings(world).secretKeyBase,
    ...Object.values(world.rsUsers || {}).map((u) => u.password),
    ...(world.rsCookieValues || []),
    ...(world.rsTokens || []),
  ].filter((s) => s && s.length >= 6);
  for (const s of secrets) out = out.split(s).join('…');
  return out
    .replace(/(\/passwords\/)[^/\s"'?#]+(\/edit)?/g, '$1…$2')
    .replace(/((?:session_id|_[a-z0-9_]*_session|remember_token|token|secret_key_base)["']?\s*[=:]\s*["']?)[^"'&;\s,}]+/gi, '$1…');
}

/** A word for a resource, in a class name, a path and its labels: "note" -> { model: Note, path: notes, label: Note }. */
function resource(name) {
  const word = String(name).trim().toLowerCase().replace(/\s+/g, '_');
  const model = word.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  const label = word.replace(/_/g, ' ');
  const path = word.endsWith('y') && !/[aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : (/(s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`);
  return { word, model, path, label, Label: label[0].toUpperCase() + label.slice(1) };
}

/**
 * Run Ruby in the app (its console: bin/rails runner -, the code read on its input). The secrets of the code stay on
 * the input; what it prints comes back, secrets taken out of anything that goes wrong.
 */
function rubyInApp(world, code) {
  const cmd = settings(world).console;
  if (!Array.isArray(cmd) || !cmd.length) {
    return Promise.reject(friendly({ message: 'No console is set for the web application.', hint: 'Set worldParameters.webApp.console in cucumber.js: the words of a command that runs the Ruby on its input in the app, e.g. ["ddev", "exec", "bin/rails", "runner", "-"].' }));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(cmd[0], cmd.slice(1), { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, WAIT.console);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(friendly({ message: `The web application's console did not start: ${hide(world, e.message)}`, hint: `Check worldParameters.webApp.console (${cmd[0]}).` })); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(friendly({ message: `The web application's console failed (exit ${code}): ${hide(world, (err || out).trim().split('\n').slice(-2).join(' ')).slice(0, 300)}`, hint: 'Check that the app is up and that its console command runs bin/rails runner - in it.' }));
    });
    child.stdin.end(code);
  });
}

/** A Ruby string literal of a text (its own quoting: no injection). */
function rb(text) {
  return JSON.stringify(String(text));
}

/** A password made for a user of a scenario: random, in memory only. */
function newPassword() {
  return `Ws-${crypto.randomBytes(15).toString('base64url')}`;
}

/** The pack's own request context, for the mail catcher and the requests outside the page. */
async function requests(world) {
  if (!world.rsRequest) world.rsRequest = await playwrightRequest.newContext({ ignoreHTTPSErrors: true });
  return world.rsRequest;
}

/** The messages the mail catcher (Mailpit's API) holds for an address, newest first: [{ ID, Subject, Created }]. */
async function mailFor(world, address) {
  const url = settings(world).mailUrl;
  if (!url) throw friendly({ message: 'No mail catcher is set for the web application.', hint: 'Set worldParameters.webApp.mailUrl in cucumber.js: the address of its mail catcher (Mailpit).' });
  let res;
  try {
    res = await (await requests(world)).get(`${url}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`, { failOnStatusCode: false });
  } catch (e) {
    throw friendly({ message: `The web application's mail catcher did not answer: ${hide(world, e.message).split('\n')[0]}`, hint: 'Check worldParameters.webApp.mailUrl (Mailpit\'s address).' });
  }
  if (res.status() !== 200) throw friendly({ message: `The web application's mail catcher answered ${res.status()}.`, hint: 'Check worldParameters.webApp.mailUrl (Mailpit\'s address).' });
  const body = await res.json();
  return (body.messages || []);
}

/** One message's text and HTML. */
async function mailMessage(world, id) {
  const res = await (await requests(world)).get(`${settings(world).mailUrl}/api/v1/message/${encodeURIComponent(id)}`, { failOnStatusCode: false });
  return res.status() === 200 ? res.json() : null;
}

/** Escape a text for a regular expression. */
function escape(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Take the errors a step allows out of webship-js's list of the browser's errors, from a point (the list's length when
 * the moment began) to now: only those matching the patterns, and only in that window. Counts them for the report.
 */
function allowErrors(world, since, patterns, moment) {
  const errs = world._jsErrors || [];
  const kept = errs.slice(0, since);
  let allowed = 0;
  for (const e of errs.slice(since)) {
    const text = `${e.message}${e.url ? ` @ ${e.url}` : ''}`;
    if (patterns.some((re) => re.test(e.message) || re.test(text))) allowed += 1;
    else kept.push(e);
  }
  if (world._jsErrors) world._jsErrors.splice(0, world._jsErrors.length, ...kept);
  if (allowed) {
    world.rsAllowed = world.rsAllowed || [];
    world.rsAllowed.push(`${moment}: ${allowed}`);
  }
  return allowed;
}

/** The values of the app's cookies now (to keep them out of any text the scenario prints). */
async function noteCookies(world) {
  if (!world.page) return;
  try {
    const cookies = await world.page.context().cookies(base(world));
    for (const c of cookies) if (c.value && !world.rsCookieValues.includes(c.value)) world.rsCookieValues.push(c.value);
  } catch (e) { /* the page is gone */ }
}

/**
 * Take every secret out of webship-js's list of the browser's errors, in place: the app's pages carry reset tokens in
 * their addresses, and webship-js prints these errors as they are. Kept until a webship-js release redacts them itself:
 * https://github.com/webship/webship-js/issues/707
 */
function redactErrors(world) {
  for (const e of world._jsErrors || []) {
    if (e.message) e.message = hide(world, e.message);
    if (e.url) e.url = hide(world, e.url);
  }
}

// The requests the page sends (for the check that it sends none outside the site), and what the scenario makes.
Before(function () {
  current = this;
  this.rsUsers = {};
  this.rsRecords = [];
  this.rsMail = [];
  this.rsTokens = [];
  this.rsCookieValues = [];
  this.rsRequests = [];
  this.rsAllowed = [];
  this.rsRequest = null;
  this.rsSignedIn = null;
  const page = this.page;
  if (page) page.on('request', (r) => { this.rsRequests.push(r.url()); });
});

// After each step (before any hook at the scenario's end, where webship-js reports them): the cookies' values noted,
// the browser's errors without secrets.
AfterStep(async function () {
  await noteCookies(this);
  redactErrors(this);
});

// What a scenario made, undone: its records, its users (with their sessions), the mail it had sent to them. Then the
// browser's errors once more without secrets, and every error a step allowed counted in the report.
After(async function () {
  await noteCookies(this);
  const users = Object.keys(this.rsUsers || {});
  const records = this.rsRecords || [];
  if (users.length || records.length) {
    const code = [
      ...records.map((r) => `${r.model}.where(id: ${Number(r.id)}).destroy_all`),
      ...users.map((email) => `User.where(email_address: ${rb(email)}).each { |u| u.sessions.destroy_all if u.respond_to?(:sessions); u.destroy }`),
    ].join('\n');
    await rubyInApp(this, code).catch(() => {});
  }
  if ((this.rsMail || []).length && settings(this).mailUrl) {
    await (await requests(this)).delete(`${settings(this).mailUrl}/api/v1/messages`, { data: { IDs: this.rsMail }, failOnStatusCode: false }).catch(() => {});
  }
  if (this.rsRequest) await this.rsRequest.dispose().catch(() => {});
  this.rsRequest = null;
  redactErrors(this);
  if (this.rsAllowed && this.rsAllowed.length && typeof this.attach === 'function') {
    await this.attach(`Browser errors the steps allowed, at their moments: ${this.rsAllowed.join('; ')}`, 'text/plain');
  }
});

module.exports = { WAIT, settings, base, hide, resource, rubyInApp, rb, newPassword, requests, mailFor, mailMessage, escape, allowErrors, noteCookies, redactErrors, failure, friendly };
