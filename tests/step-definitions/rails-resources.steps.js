'use strict';

// A scaffold's resources, by the framework's conventions: /<resources>/new and its labelled fields, "Create <Resource>",
// a record's page at /<resources>/<id> with "Edit this <resource>" and "Destroy this <resource>" (and its confirm), the
// list at /<resources> where each record is the element of its dom_id (<resource>_<id>), the notices the app sets, and
// the errors that refuse a record. Forms are sent by Turbo (fetch): every step waits on the app's answer and on the
// address, never on a page load. What a scenario makes is removed at its end, through the app's console.

const { When, Then } = require('@cucumber/cucumber');
const { gotoUrl } = require('webship-js/tests/step-definitions/webship');
const h = require('./rails-support');

/** Fill a form's fields by their labels, from a table of | field | value | rows. */
async function fillByLabels(world, table) {
  const page = world.page;
  for (const [label, value] of table.raw()) {
    const field = page.getByLabel(label, { exact: true }).first();
    if (!(await field.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true, () => false))) {
      const labels = (await page.locator('form label').allInnerTexts().catch(() => [])).map((l) => l.trim()).filter(Boolean);
      throw h.failure(page, `The web application's form has no field "${label}"${labels.length ? `; it has ${labels.map((l) => `"${l}"`).join(', ')}` : ''}.`, { hint: 'Name a field by its label, as the form shows it.' });
    }
    await field.fill(value);
  }
}

/** Press a form's button and wait for the app's answer to it; resolves with that answer. */
async function press(world, name) {
  const page = world.page;
  const button = page.getByRole('button', { name, exact: true }).first();
  if (!(await button.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true, () => false))) {
    throw h.failure(page, `The web application's page shows no "${name}" button.`, { hint: 'A scaffold\'s form says "Create <Resource>" and "Update <Resource>".' });
  }
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() !== 'GET' && new URL(r.url()).origin === new URL(h.base(world)).origin, { timeout: h.WAIT.element }),
    button.click(),
  ]);
  return res;
}

/** A record's id, found on the resource's list by a text it shows (its element is its dom_id, <resource>_<id>). */
async function findRecord(world, r, text) {
  const page = world.page;
  await gotoUrl(page, `${h.base(world)}/${r.path}`);
  const item = page.locator(`[id^="${r.word}_"]`).filter({ hasText: text }).first();
  if (!(await item.waitFor({ state: 'attached', timeout: h.WAIT.element }).then(() => true, () => false))) {
    const shown = (await page.locator(`[id^="${r.word}_"]`).count().catch(() => 0));
    throw h.failure(page, `The web application lists no ${r.label} "${text}" (it lists ${shown}).`, { hint: `Make it first: When I create a "${r.word}" in the web application with: ...` });
  }
  const id = (await item.getAttribute('id')).slice(r.word.length + 1);
  return id;
}

/**
 * Make a record through the resource's new form (/<resources>/new), its fields by their labels; the app answers with
 * the record's page. Removed at the scenario's end.
 *
 * Example #1: When I create a "note" in the web application with:
 *               | Title | The harbour walk |
 * Example #2: When we create a "note" in the web application with:
 *               | Title | The lighthouse steps |
 *               | Body  | Ninety-one steps.    |
 * Example #3: And I create a "note" in the web application with:
 *               | Title | The market list |
 * Example #4: Given I create a "book" in the web application with:
 *               | Name | The quiet garden |
 * Example #5: * I create a "note" in the web application with:
 *               | Title | Webship notes |
 *
 */
When(/^(?:I|we) create a "([^"]+)" in the web application with:$/, async function (name, table) {
  const page = this.page;
  const r = h.resource(name);
  await gotoUrl(page, `${h.base(this)}/${r.path}/new`);
  await fillByLabels(this, table);
  const res = await press(this, `Create ${r.Label}`);
  await page.waitForURL((u) => new RegExp(`/${r.path}/\\d+$`).test(new URL(u).pathname), { timeout: h.WAIT.element }).catch(() => {});
  const m = new URL(page.url()).pathname.match(new RegExp(`/${r.path}/(\\d+)$`));
  if (!m) {
    const errors = (await page.locator('#error_explanation, [id$="error_explanation"], form div:has(> ul)').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    throw h.failure(page, `The web application did not make the ${r.label}: it answered ${res.status()}${errors ? ` and says "${errors.slice(0, 160)}"` : ''}.`, { hint: 'A record the app refuses shows why: When I try to create a "…" in the web application with: …, then Then the web application should show the error "…"' });
  }
  this.rsRecords.push({ model: r.model, id: m[1] });
});

/**
 * Send the resource's new form expecting the app to refuse it (422, its errors shown). The browser's own console line for
 * that answer ("Failed to load resource … 422 … @ <address>/<resources>") is allowed in this step only.
 *
 * Example #1: When I try to create a "note" in the web application with:
 *               | Title |  |
 * Example #2: When we try to create a "note" in the web application with:
 *               | Body | No title at all. |
 * Example #3: And I try to create a "note" in the web application with:
 *               | Title |  |
 * Example #4: Given I try to create a "book" in the web application with:
 *               | Name |  |
 * Example #5: * I try to create a "note" in the web application with:
 *               | Title |  |
 *
 */
When(/^(?:I|we) try to create a "([^"]+)" in the web application with:$/, async function (name, table) {
  const page = this.page;
  const r = h.resource(name);
  const since = (this._jsErrors || []).length;
  await gotoUrl(page, `${h.base(this)}/${r.path}/new`);
  await fillByLabels(this, table);
  const res = await press(this, `Create ${r.Label}`);
  if (res.status() !== 422) {
    const m = new URL(page.url()).pathname.match(new RegExp(`/${r.path}/(\\d+)$`));
    if (m) this.rsRecords.push({ model: r.model, id: m[1] });
    throw h.failure(page, `The web application answered the ${r.label}'s form with ${res.status()}, not 422: it took the record.`, { hint: 'The app refuses a record its validations do not allow; check the model\'s validations.' });
  }
  await page.waitForTimeout(300);
  const origin = h.escape(new URL(h.base(this)).origin);
  h.allowErrors(this, since, [new RegExp(`^Failed to load resource: the server responded with a status of 422 \\([^)]*\\) @ ${origin}/${h.escape(r.path)}$`)], `the ${r.label}'s refusal`);
});

/**
 * Open a record found on the list by a text it shows, edit it with its form, and wait for the app's answer.
 *
 * Example #1: When I edit the "note" "The harbour walk" in the web application with:
 *               | Title | The harbour walk, at dusk |
 * Example #2: When we edit the "note" "The lighthouse steps" in the web application with:
 *               | Body | Counted three times. |
 * Example #3: And I edit the "note" "The market list" in the web application with:
 *               | Title | The market list, Saturday |
 * Example #4: Given I edit the "book" "The quiet garden" in the web application with:
 *               | Name | The quiet garden, again |
 * Example #5: * I edit the "note" "Webship notes" in the web application with:
 *               | Title | Webship notes, edited |
 *
 */
When(/^(?:I|we) edit the "([^"]+)" "([^"]+)" in the web application with:$/, async function (name, text, table) {
  const page = this.page;
  const r = h.resource(name);
  const id = await findRecord(this, r, text);
  await gotoUrl(page, `${h.base(this)}/${r.path}/${id}/edit`);
  await fillByLabels(this, table);
  const res = await press(this, `Update ${r.Label}`);
  await page.waitForURL((u) => new URL(u).pathname === `/${r.path}/${id}`, { timeout: h.WAIT.element }).catch(() => {});
  if (new URL(page.url()).pathname !== `/${r.path}/${id}`) {
    throw h.failure(page, `The web application did not take the ${r.label}'s changes: it answered ${res.status()}.`, { hint: 'Check the values against the model\'s validations.' });
  }
});

/**
 * Destroy a record found on the list by a text it shows: its page's "Destroy this <resource>", and the browser's confirm
 * answered (confirm: the record goes; cancel: it stays).
 *
 * Example #1: When I destroy the "note" "The harbour walk" in the web application and confirm
 * Example #2: When we destroy the "note" "The lighthouse steps" in the web application and cancel
 * Example #3: And I destroy the "note" "The market list" in the web application and confirm
 * Example #4: Given I destroy the "book" "The quiet garden" in the web application and cancel
 * Example #5: * I destroy the "note" "Webship notes" in the web application and confirm
 *
 */
When(/^(?:I|we) destroy the "([^"]+)" "([^"]+)" in the web application and (confirm|cancel)$/, async function (name, text, answer) {
  const page = this.page;
  const r = h.resource(name);
  const id = await findRecord(this, r, text);
  await gotoUrl(page, `${h.base(this)}/${r.path}/${id}`);
  const button = page.getByRole('button', { name: `Destroy this ${r.label}`, exact: true }).first();
  if (!(await button.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true, () => false))) {
    throw h.failure(page, `The web application's page of the ${r.label} shows no "Destroy this ${r.label}".`, { hint: 'A scaffold\'s show page carries it.' });
  }
  let asked = null;
  page.once('dialog', async (d) => { asked = d.message(); if (answer === 'confirm') await d.accept(); else await d.dismiss(); });
  if (answer === 'confirm') {
    await Promise.all([
      page.waitForResponse((res) => res.request().method() !== 'GET' && new URL(res.url()).pathname === `/${r.path}/${id}`, { timeout: h.WAIT.element }),
      button.click(),
    ]);
    await page.waitForURL((u) => new URL(u).pathname === `/${r.path}`, { timeout: h.WAIT.element }).catch(() => {});
  } else {
    await button.click();
    await page.waitForTimeout(600);
  }
  if (asked === null) {
    throw h.failure(page, `The web application destroyed the ${r.label} without asking first.`, { hint: 'Turbo asks with the form\'s data-turbo-confirm (button_to …, form: { data: { turbo_confirm: "…" } }).' });
  }
  this.rsAsked = asked;
});

/**
 * The resource's list (/<resources>) shows a record with this text.
 *
 * Example #1: Then the web application should list the "note" "The harbour walk"
 * Example #2: And the web application should list the "note" "The lighthouse steps"
 * Example #3: Then the web application should list the "note" "The market list"
 * Example #4: And the web application should list the "book" "The quiet garden"
 * Example #5: * the web application should list the "note" "Webship notes"
 *
 */
Then(/^the web application should list the "([^"]+)" "([^"]+)"$/, async function (name, text) {
  await findRecord(this, h.resource(name), text);
});

/**
 * The resource's list (/<resources>) shows no record with this text.
 *
 * Example #1: Then the web application should not list the "note" "The harbour walk"
 * Example #2: And the web application should not list the "note" "The lighthouse steps"
 * Example #3: Then the web application should not list the "note" "The market list"
 * Example #4: And the web application should not list the "book" "The quiet garden"
 * Example #5: * the web application should not list the "note" "Webship notes"
 *
 */
Then(/^the web application should not list the "([^"]+)" "([^"]+)"$/, async function (name, text) {
  const page = this.page;
  const r = h.resource(name);
  await gotoUrl(page, `${h.base(this)}/${r.path}`);
  await page.waitForLoadState('domcontentloaded');
  const n = await page.locator(`[id^="${r.word}_"]`).filter({ hasText: text }).count();
  if (n) throw h.failure(page, `The web application still lists the ${r.label} "${text}".`, { hint: `Destroy it first: When I destroy the "${r.word}" "${text}" in the web application and confirm` });
});

/**
 * The page shows this text: a notice or an alert the app set ("Note was successfully created."), or any text of it.
 *
 * Example #1: Then the web application should say "Note was successfully created."
 * Example #2: And the web application should say "Note was successfully destroyed."
 * Example #3: Then the web application should say "Try another email address or password."
 * Example #4: And the web application should say "Password has been reset."
 * Example #5: * the web application should say "Note was successfully updated."
 *
 */
Then(/^the web application should say "([^"]+)"$/, async function (text) {
  const page = this.page;
  const found = page.getByText(text, { exact: false }).first();
  if (!(await found.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true, () => false))) {
    const first = (await page.locator('body').innerText().catch(() => '')).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).join(' | ');
    throw h.failure(page, `The web application does not say "${text}"; it shows "${h.hide(this, first).slice(0, 160)}".`, { hint: 'A notice shows once, on the page the app sends the browser to after a form.' });
  }
});

/**
 * The refused form shows this error among its errors (the scaffold's "… prohibited this … from being saved:" list).
 *
 * Example #1: Then the web application should show the error "Title can't be blank"
 * Example #2: And the web application should show the error "1 error prohibited this note from being saved"
 * Example #3: Then the web application should show the error "Name can't be blank"
 * Example #4: And the web application should show the error "Title can't be blank"
 * Example #5: * the web application should show the error "Title is too long"
 *
 */
Then(/^the web application should show the error "([^"]+)"$/, async function (text) {
  const page = this.page;
  const errors = page.locator('div:has(> h2:has-text("prohibited this")), #error_explanation').first();
  const shown = (await errors.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => errors.innerText(), () => '')).replace(/\s+/g, ' ').trim();
  if (!shown.includes(text)) {
    throw h.failure(page, shown ? `The web application's errors do not say "${text}"; they say "${shown.slice(0, 200)}".` : `The web application shows no errors on its form.`, { hint: 'Send a form the app refuses first: When I try to create a "…" in the web application with: …' });
  }
});
