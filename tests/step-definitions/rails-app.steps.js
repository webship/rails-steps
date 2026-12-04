'use strict';

// The app as a whole: its session cookies' flags for the page's scheme, its refusal of a form without its CSRF token,
// its health check, a password reset by mail (the mail read from the app's mail catcher, never its log; the link
// followed; a used link refused), its development error page, and the check that the page asks no other site.

const { When, Then } = require('@cucumber/cucumber');
const { gotoUrl } = require('webship-js/tests/step-definitions/webship');
const h = require('./rails-support');

/**
 * The app's cookies are HttpOnly, SameSite=Lax, and Secure exactly when the page is https (plain on http: a Secure
 * cookie would never come back over http).
 *
 * Example #1: Then the web application's session cookies should be safe for its scheme
 * Example #2: And the web application's session cookies should be safe for its scheme
 * Example #3: Then the web application's session cookies should be safe for its scheme
 * Example #4: And the web application's session cookies should be safe for its scheme
 * Example #5: * the web application's session cookies should be safe for its scheme
 *
 */
Then(/^the web application's session cookies should be safe for its scheme$/, async function () {
  const page = this.page;
  const https = new URL(h.base(this)).protocol === 'https:';
  const cookies = await page.context().cookies(h.base(this));
  if (!cookies.length) throw h.failure(page, 'The web application has set no cookie.', { hint: 'Sign in first: the session cookies come with a session.' });
  const wrong = [];
  for (const c of cookies) {
    if (!c.httpOnly) wrong.push(`${c.name} is not HttpOnly`);
    if (c.sameSite !== 'Lax' && c.sameSite !== 'Strict') wrong.push(`${c.name} is SameSite=${c.sameSite}`);
    if (https && !c.secure) wrong.push(`${c.name} is not Secure on https`);
    if (!https && c.secure) wrong.push(`${c.name} is Secure on plain http (it never comes back)`);
  }
  if (wrong.length) {
    throw h.failure(page, `The web application's cookies are not safe for ${https ? 'https' : 'http'}: ${wrong.join('; ')}.`, {
      hint: 'Behind a TLS proxy the app sees http: trust its X-Forwarded-Proto and flag cookies on secure requests only (config.force_ssl with ssl_options redirect: false), never on plain http.',
    });
  }
});

/**
 * A form posted without the app's CSRF token (outside the page, with the page's cookies) is refused: 422.
 *
 * Example #1: Then the web application should refuse a "POST /notes" without its CSRF token
 * Example #2: And the web application should refuse a "POST /session" without its CSRF token
 * Example #3: Then the web application should refuse a "POST /passwords" without its CSRF token
 * Example #4: And the web application should refuse a "DELETE /session" without its CSRF token
 * Example #5: * the web application should refuse a "PATCH /notes/1" without its CSRF token
 *
 */
Then(/^the web application should refuse a "(POST|PATCH|PUT|DELETE) (\/[^"]*)" without its CSRF token$/, async function (method, path) {
  const page = this.page;
  let res;
  try {
    res = await page.context().request.fetch(`${h.base(this)}${path}`, { method, form: { probe: 'webship' }, failOnStatusCode: false, maxRedirects: 0 });
  } catch (e) {
    throw h.failure(page, `The web application did not answer ${method} ${path}: ${h.hide(this, e.message).split('\n')[0]}`, { hint: 'Check that it is up at the launch URL.' });
  }
  if (res.status() !== 422) {
    throw h.failure(page, `The web application answered ${method} ${path} without its CSRF token with ${res.status()}, not 422.`, { hint: 'Rails refuses it with protect_from_forgery (on by default in ActionController::Base).' });
  }
});

/**
 * The app's health check (/up) answers 200.
 *
 * Example #1: Then the web application's health check should answer 200
 * Example #2: And the web application's health check should answer 200
 * Example #3: Then the web application's health check should answer 200
 * Example #4: And the web application's health check should answer 200
 * Example #5: * the web application's health check should answer 200
 *
 */
Then(/^the web application's health check should answer 200$/, async function () {
  let status = 0;
  try {
    status = (await (await h.requests(this)).get(`${h.base(this)}/up`, { failOnStatusCode: false })).status();
  } catch (e) {
    throw h.failure(this.page, `The web application's health check did not answer: ${h.hide(this, e.message).split('\n')[0]}`, { hint: 'Check that it is up at the launch URL.' });
  }
  if (status !== 200) throw h.failure(this.page, `The web application's health check answered ${status}, not 200.`, { hint: 'Rails answers /up with rails/health#show: 500 when the app did not boot.' });
});

/**
 * Ask for a password reset for a user the scenario made, at /passwords/new.
 *
 * Example #1: When I ask the web application to reset the password of "reader@example.com"
 * Example #2: When we ask the web application to reset the password of "editor@example.com"
 * Example #3: And I ask the web application to reset the password of "reader@example.com"
 * Example #4: Given I ask the web application to reset the password of "night-shift@example.org"
 * Example #5: * I ask the web application to reset the password of "visitor@example.com"
 *
 */
When(/^(?:I|we) ask the web application to reset the password of "([^"]+@[^"]+)"$/, async function (email) {
  const page = this.page;
  if (!this.rsUsers[email]) throw h.failure(page, `The scenario has made no user "${email}": a reset is only ever asked for one.`, { hint: `Make it first: Given the web application has a user "${email}"` });
  this.rsResetSince = Date.now() - 2000;
  await gotoUrl(page, `${h.base(this)}/passwords/new`);
  await page.locator('#email_address').fill(email);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/passwords', { timeout: h.WAIT.element }),
    page.getByRole('button', { name: /Email reset instructions/i }).click(),
  ]);
  await page.waitForURL((u) => new URL(u).pathname !== '/passwords/new', { timeout: h.WAIT.element }).catch(() => {});
});

/**
 * The app's mail catcher holds a mail to this address, sent since the reset was asked, with a password-reset link; the
 * link is kept in memory for the scenario (never shown), and the mail is removed at its end.
 *
 * Example #1: Then the web application should have mailed "reader@example.com" a password reset link
 * Example #2: And the web application should have mailed "editor@example.com" a password reset link
 * Example #3: Then the web application should have mailed "night-shift@example.org" a password reset link
 * Example #4: And the web application should have mailed "reader@example.com" a password reset link
 * Example #5: * the web application should have mailed "visitor@example.com" a password reset link
 *
 */
Then(/^the web application should have mailed "([^"]+@[^"]+)" a password reset link$/, async function (email) {
  const end = Date.now() + h.WAIT.mail;
  const since = this.rsResetSince || 0;
  let found = null;
  let seen = 0;
  while (Date.now() < end && !found) {
    const messages = (await h.mailFor(this, email)).filter((m) => Date.parse(m.Created) >= since);
    seen = messages.length;
    for (const m of messages) {
      if (!this.rsMail.includes(m.ID)) this.rsMail.push(m.ID);
      const full = await h.mailMessage(this, m.ID);
      const text = `${(full && full.Text) || ''}\n${(full && full.HTML) || ''}`;
      const link = text.match(/https?:\/\/[^\s"'<>]+\/passwords\/([^/\s"'<>]+)\/edit/);
      if (link) { found = { url: link[0], token: link[1] }; break; }
    }
    if (!found) await this.page.waitForTimeout(500);
  }
  if (!found) {
    throw h.failure(this.page, `The web application's mail catcher holds ${seen ? `${seen} mail(s) to "${email}" but none with a password reset link` : `no mail to "${email}"`} since the reset was asked.`, {
      hint: 'Check the app\'s mail delivery (SMTP to the mail catcher) and worldParameters.webApp.mailUrl.',
    });
  }
  this.rsTokens.push(found.token);
  this.rsReset = { email, url: found.url };
});

/**
 * Follow the reset link from the mail (its path, at the app's address) and set a new password (random, in memory, now
 * the user's); waits for the app's answer.
 *
 * Example #1: When I follow the password reset link and choose a new password
 * Example #2: When we follow the password reset link and choose a new password
 * Example #3: And I follow the password reset link and choose a new password
 * Example #4: Then I follow the password reset link and choose a new password
 * Example #5: * I follow the password reset link and choose a new password
 *
 */
When(/^(?:I|we) follow the password reset link and choose a new password$/, async function () {
  const page = this.page;
  if (!this.rsReset) throw h.failure(page, 'The scenario has no password reset link.', { hint: 'Read it from the mail first: Then the web application should have mailed "…" a password reset link' });
  const path = new URL(this.rsReset.url).pathname;
  await gotoUrl(page, `${h.base(this)}${path}`);
  const field = page.locator('#password');
  if (!(await field.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true, () => false))) {
    throw h.failure(page, 'The web application shows no new-password form at the reset link.', { hint: 'A used or expired link sends the browser to /passwords/new.' });
  }
  const password = h.newPassword();
  for (const sel of ['#password', '#password_confirmation']) {
    await page.locator(sel).evaluate((input, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, password);
  }
  await Promise.all([
    // The form sends to the token's own address (/passwords/<token>), not the page's (/passwords/<token>/edit).
    page.waitForResponse((r) => r.request().method() !== 'GET' && new URL(r.url()).pathname.startsWith('/passwords/'), { timeout: h.WAIT.element }),
    page.getByRole('button', { name: /^Save$/i }).click(),
  ]);
  await page.waitForURL((u) => new URL(u).pathname === '/session/new', { timeout: h.WAIT.element }).catch(() => {});
  this.rsUsers[this.rsReset.email].password = password;
});

/**
 * The reset link, once used, is refused: the app sends the browser back to ask again.
 *
 * Example #1: Then the password reset link should be refused by the web application
 * Example #2: And the password reset link should be refused by the web application
 * Example #3: Then the password reset link should be refused by the web application
 * Example #4: And the password reset link should be refused by the web application
 * Example #5: * the password reset link should be refused by the web application
 *
 */
Then(/^the password reset link should be refused by the web application$/, async function () {
  const page = this.page;
  if (!this.rsReset) throw h.failure(page, 'The scenario has no password reset link.', { hint: 'Read it from the mail first: Then the web application should have mailed "…" a password reset link' });
  await gotoUrl(page, `${h.base(this)}${new URL(this.rsReset.url).pathname}`);
  await page.waitForURL((u) => new URL(u).pathname === '/passwords/new', { timeout: h.WAIT.element }).catch(() => {});
  if (await page.locator('#password_confirmation').isVisible().catch(() => false)) {
    throw h.failure(page, 'The web application still takes the password reset link.', { hint: 'A reset link works once: use it first, When I follow the password reset link and choose a new password' });
  }
});

/**
 * In development, the app's error page for a record that is not there (ActiveRecord::RecordNotFound), with nothing of
 * the scenario's secrets on it. Tag the scenario @development: a production app answers a plain 404 page.
 *
 * Example #1: Then the web application should show its error page for a missing "note"
 * Example #2: And the web application should show its error page for a missing "note"
 * Example #3: Then the web application should show its error page for a missing "book"
 * Example #4: And the web application should show its error page for a missing "note"
 * Example #5: * the web application should show its error page for a missing "note"
 *
 */
Then(/^the web application should show its error page for a missing "([^"]+)"$/, async function (name) {
  const page = this.page;
  const r = h.resource(name);
  const since = (this._jsErrors || []).length;
  await gotoUrl(page, `${h.base(this)}/${r.path}/999999999`).catch(() => {});
  const head = (await page.locator('h1, h2').first().innerText({ timeout: h.WAIT.element }).catch(() => '')).trim();
  // The page answers 404: the browser's own console line for it is allowed here only.
  await page.waitForTimeout(300);
  h.allowErrors(this, since, [new RegExp(`^Failed to load resource: the server responded with a status of 404 \\([^)]*\\) @ ${h.escape(new URL(h.base(this)).origin)}/${h.escape(r.path)}/999999999$`)], 'the error page');
  if (!/RecordNotFound/.test(head)) {
    throw h.failure(page, `The web application shows no error page for a missing ${r.label}${head ? `; it shows "${head.slice(0, 120)}"` : ''}.`, { hint: 'In development the app shows its exception page; a production app answers a plain 404 (tag the scenario @development).' });
  }
  const html = await page.content();
  const leaked = Object.values(this.rsUsers || {}).some((u) => u.password && html.includes(u.password)) || (h.settings(this).secretKeyBase && html.includes(h.settings(this).secretKeyBase));
  if (leaked) throw h.failure(page, 'The web application\'s error page shows a secret of the scenario.', { hint: 'Its request parameters must be filtered (config.filter_parameters).' });
});

/**
 * Every request the page sent in the scenario went to the app's own address: nothing to another site.
 *
 * Example #1: Then the web application should have sent no request outside its address
 * Example #2: And the web application should have sent no request outside its address
 * Example #3: Then the web application should have sent no request outside its address
 * Example #4: And the web application should have sent no request outside its address
 * Example #5: * the web application should have sent no request outside its address
 *
 */
Then(/^the web application should have sent no request outside its address$/, async function () {
  const origin = new URL(h.base(this)).origin;
  const outside = (this.rsRequests || []).filter((u) => /^https?:/.test(u) && new URL(u).origin !== origin);
  if (outside.length) {
    throw h.failure(this.page, `The web application's pages sent ${outside.length} request(s) outside ${origin}: ${[...new Set(outside.map((u) => new URL(u).origin))].join(', ')}.`, {
      hint: 'An import map pin, a font or a script from another site: pin it locally (bin/importmap pin … --download).',
    });
  }
});
