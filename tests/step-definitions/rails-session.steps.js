'use strict';

// Users and their sessions, the way the framework's authentication generator makes them: a user made in the app
// through its console (removed at the scenario's end), signing in at /session/new, signing out with the app's
// "Sign out", and the check that a page then asks to sign in again. A password is handed to the page in memory, set into
// the password field by its id: never in a step's words, never typed through a tool's argument, never in a message.

const { Given, When, Then } = require('@cucumber/cucumber');
const { gotoUrl } = require('webship-js/tests/step-definitions/webship');
const h = require('./rails-support');

/** Fill the sign-in form and submit it; resolves with the response of its post. */
async function submitSignIn(world, email, password) {
  const page = world.page;
  await gotoUrl(page, `${h.base(world)}/session/new`);
  const field = page.locator('#email_address');
  if (!(await field.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true, () => false))) {
    throw h.failure(page, 'The web application shows no sign-in form at /session/new.', { hint: 'The authentication generator makes it (bin/rails generate authentication).' });
  }
  await field.fill(email);
  await page.locator('#password').evaluate((input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, password);
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/session', { timeout: h.WAIT.element }),
    page.getByRole('button', { name: /^Sign in$/i }).click(),
  ]);
  // Turbo follows the app's redirect after the answer: the page leaves the sign-in form when it signed in, and comes back
  // to it with the app's alert when it did not.
  await page.waitForURL((u) => new URL(u).pathname !== '/session/new', { timeout: 5000 }).catch(() => {});
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  return res;
}

/**
 * The app has a user with this email address, made through its console with a password made for it (random, in memory
 * only); removed, with its sessions, at the scenario's end.
 *
 * Example #1: Given the web application has a user "reader@example.com"
 * Example #2: And the web application has a user "editor@example.com"
 * Example #3: Given the web application has a user "night-shift@example.org"
 * Example #4: And the web application has a user "reader@example.com"
 * Example #5: * the web application has a user "visitor@example.com"
 *
 */
Given(/^the web application has a user "([^"]+@[^"]+)"$/, async function (email) {
  const password = h.newPassword();
  const out = await h.rubyInApp(this, [
    `if User.exists?(email_address: ${h.rb(email)}) then puts "taken" else`,
    `  User.create!(email_address: ${h.rb(email)}, password: ${h.rb(password)})`,
    '  puts "made"',
    'end',
  ].join('\n'));
  if (/taken/.test(out)) {
    throw h.failure(this.page, `The web application already has a user "${email}" this scenario did not make.`, { hint: 'A scenario makes its own users and removes them at its end: pick an address the app does not have.' });
  }
  if (!/made/.test(out)) throw h.failure(this.page, `The web application did not make the user "${email}".`, { hint: 'Its console ran, but said nothing: check that the app has a User model (bin/rails generate authentication).' });
  this.rsUsers[email] = { password };
});

/**
 * Sign in at the app's sign-in page as a user the scenario made, with its password; ends on the page the app sends a
 * signed-in person to.
 *
 * Example #1: Given I am signed in to the web application as "reader@example.com"
 * Example #2: Given we are signed in to the web application as "editor@example.com"
 * Example #3: When I am signed in to the web application as "reader@example.com"
 * Example #4: And I am signed in to the web application as "night-shift@example.org"
 * Example #5: * I am signed in to the web application as "visitor@example.com"
 *
 */
Given(/^(?:I am|we are) signed in to the web application as "([^"]+@[^"]+)"$/, async function (email) {
  const user = this.rsUsers[email];
  if (!user) throw h.failure(this.page, `The scenario has made no user "${email}".`, { hint: `Make it first: Given the web application has a user "${email}"` });
  await submitSignIn(this, email, user.password);
  if (new URL(this.page.url()).pathname === '/session/new') {
    const said = (await this.page.locator('body').innerText().catch(() => '')).split('\n').filter(Boolean)[0] || '';
    throw h.failure(this.page, `The web application did not sign "${email}" in${said ? `: it says "${h.hide(this, said)}"` : ''}.`, { hint: 'Check the user\'s password (the scenario\'s own), and the app\'s rate limit on signing in (10 tries in 3 minutes).' });
  }
  this.rsSignedIn = email;
});

/**
 * Try to sign in with a password that is not the user's; the app refuses it and stays on its sign-in page.
 *
 * Example #1: When I try to sign in to the web application as "reader@example.com" with a wrong password
 * Example #2: When we try to sign in to the web application as "editor@example.com" with a wrong password
 * Example #3: And I try to sign in to the web application as "reader@example.com" with a wrong password
 * Example #4: Given I try to sign in to the web application as "night-shift@example.org" with a wrong password
 * Example #5: * I try to sign in to the web application as "visitor@example.com" with a wrong password
 *
 */
When(/^(?:I|we) try to sign in to the web application as "([^"]+@[^"]+)" with a wrong password$/, async function (email) {
  await submitSignIn(this, email, `wrong-${h.newPassword()}`);
});

/**
 * Sign out with the app's own "Sign out" (DELETE /session); waits for its answer.
 *
 * Example #1: When I sign out of the web application
 * Example #2: When we sign out of the web application
 * Example #3: And I sign out of the web application
 * Example #4: Then I sign out of the web application
 * Example #5: * I sign out of the web application
 *
 */
When(/^(?:I|we) sign out of the web application$/, async function () {
  const page = this.page;
  const out = page.getByRole('button', { name: /^Sign out$/i }).first();
  if (!(await out.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true, () => false))) {
    throw h.failure(page, 'The web application shows no "Sign out".', { hint: 'Sign in first; the app\'s layout carries a "Sign out" button (button_to "Sign out", session_path, method: :delete).' });
  }
  await Promise.all([
    page.waitForResponse((r) => r.request().method() !== 'GET' && new URL(r.url()).pathname === '/session', { timeout: h.WAIT.element }),
    out.click(),
  ]);
  await page.waitForURL((u) => new URL(u).pathname === '/session/new', { timeout: h.WAIT.element }).catch(() => {});
  this.rsSignedIn = null;
});

/**
 * Nobody is signed in: the app's home page sends the browser to its sign-in page.
 *
 * Example #1: Then I should be signed out of the web application
 * Example #2: And I should be signed out of the web application
 * Example #3: Then we should be signed out of the web application
 * Example #4: And we should be signed out of the web application
 * Example #5: * I should be signed out of the web application
 *
 */
Then(/^(?:I|we) should be signed out of the web application$/, async function () {
  const page = this.page;
  await gotoUrl(page, `${h.base(this)}/`);
  await page.waitForURL((u) => new URL(u).pathname === '/session/new', { timeout: h.WAIT.element }).catch(() => {});
  const where = new URL(page.url()).pathname;
  if (where !== '/session/new') {
    throw h.failure(page, `The web application still lets the browser in: its home page answered at ${where}, not its sign-in page.`, { hint: 'Sign out first: When I sign out of the web application' });
  }
});
