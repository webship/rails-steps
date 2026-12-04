// A feature file, a scenario (file:line), a folder or a rerun file named on
// the command line of cucumber-js runs alone: `npx cucumber-js
// tests/features/app.feature`. cucumber-js 12 adds the paths of the
// command line to the `paths` of this file instead of using them alone, so
// `paths` is left empty when the command line names any, as in webship-js.
const OPTIONS_WITH_A_VALUE = new Set([
  '-c', '--config', '-f', '--format', '--format-options', '--i18n-keywords',
  '-i', '--import', '-l', '--loader', '--language', '--name', '--order',
  '-p', '--profile', '--parallel', '--plugin', '--plugin-options',
  '-r', '--require', '--require-module', '--retry', '--retry-tag-filter',
  '--shard', '-t', '--tags', '--world-parameters',
]);

function commandLinePaths() {
  // Only when cucumber-js itself runs, not when another script reads this file.
  if (!/cucumber(-js|\.js)?$/.test(String(process.argv[1] || ''))) return [];
  const args = process.argv.slice(2);
  const paths = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith('-')) {
      if (OPTIONS_WITH_A_VALUE.has(args[i])) i += 1;
    } else {
      paths.push(args[i]);
    }
  }
  return paths;
}

// The demo of this repository's own suite, made by .github/scripts/build-demo.sh <line>: an app of the framework's
// line made at the build (demo/rails-demo-app.sh) on the official Ruby image by its digest, in development mode, capped
// at 512 MB, its mail to a mail catcher beside it. LINE picks the line (8.1.4.1 by default, the latest; or 8.0.5.2):
//   8.1.4.1   http://127.0.0.1:8780   (its mail at http://127.0.0.1:8790)
//   8.0.5.2   http://127.0.0.1:8781   (its mail at http://127.0.0.1:8791)
// LAUNCH_URL, WEB_APP_MAIL_URL and WEB_APP_CONSOLE point the suite at another app (the one the Webship Workspace's
// plugin builds).
const line = process.env.LINE === '8.0.5.2' ? '8.0.5.2' : '8.1.4.1';
const launchUrl = process.env.LAUNCH_URL || `http://127.0.0.1:${line === '8.0.5.2' ? 8781 : 8780}`;
const mailUrl = process.env.WEB_APP_MAIL_URL || `http://127.0.0.1:${line === '8.0.5.2' ? 8791 : 8790}`;
// The app's console: a command that runs the Ruby it reads on its input in the app (bin/rails runner -). JSON words.
const console_ = process.env.WEB_APP_CONSOLE ? JSON.parse(process.env.WEB_APP_CONSOLE)
  : ['docker', 'exec', '-i', `rails-steps-${line.replace(/\./g, '-')}`, 'bin/rails', 'runner', '-'];

// The default lane: no work in progress, no assertion that must fail (tests/check-must-fail.js runs them), the
// scenarios of the line only (@line-8-1, @line-8-0), and those that need the development error page only where it is
// (WEB_APP_ENV=production leaves them out).
const lane = ['not @wip', 'not @must-fail', line === '8.0.5.2' ? 'not @line-8-1' : 'not @line-8-0',
  ...(process.env.WEB_APP_ENV === 'production' ? ['not @development'] : [])].join(' and ');

// No browser error is let through for the whole suite: the web client's own errors are allowed by its steps, each only
// at its own moment, and counted in the report.
const IGNORED = [];

module.exports = {
  default: {
    // The step timeout is webship-js's (45 s, set when it loads): WEBSHIP_STEP_TIMEOUT=<milliseconds> changes it; a `timeout` key here is ignored.
    requireModule: ['tsx/cjs'],
    require: [
      'node_modules/webship-js/tests/step-definitions/**/*.js',          // Webship-js core step definitions (auto HTML report on exit; disable: WEBSHIP_REPORT_DISABLE=1).
      'tests/step-definitions/**/*.js',                                  // The step definitions of this pack.
    ],
    // FEATURES=tests/features/a.feature,tests/features/b.feature runs a subset too.
    paths: process.env.FEATURES ? process.env.FEATURES.split(',') : (commandLinePaths().length ? [] : ['tests/features/**/*.feature']),
    // CUCUMBER_TAGS=@critical runs another lane.
    tags: process.env.CUCUMBER_TAGS || lane,
    format: [
      '@cucumber/pretty-formatter',
      // REPORT_NAME=must-fail keeps the report of another run (tests/check-must-fail.js) apart.
      `json:tests/reports/${process.env.REPORT_NAME || 'cucumber_report'}.json`,
    ],
    formatOptions: {
      // Colours follow the terminal (GitHub Actions counts as one); FORCE_COLOR=1
      // or FORCE_COLOR=0 sets them. cucumber-js 12 deprecated `colorsEnabled`.
      theme: {
        'feature keyword': ['bold', 'blue'],
        'feature name': ['blue', 'underline'],
        'feature description': ['blueBright'],
        'scenario keyword': ['bold', 'magenta'],
        'scenario name': ['magenta', 'underline'],
        'step keyword': ['bold', 'green'],
        'step text': ['greenBright', 'italic'],
      },
    },
    worldParameters: {
      launchUrl,
      // The settings of this pack (the README lists them): the app's console, its mail catcher, its secret (only to keep
      // it out of the output), from the environment, never in a feature.
      webApp: {
        console: console_,
        mailUrl,
        secretKeyBase: process.env.RAILS_DEMO_SECRET_KEY_BASE || process.env.WEB_APP_SECRET_KEY_BASE || '',
      },
      // No Playwright trace and no HAR file: a password-reset link carries its token in its address, and a trace or a HAR
      // would keep it, with every cookie. The pack never turns either on.
      // Video of the browser: 'off', 'on', 'on-failure' or 'tag' (scenarios tagged @video; @no-video opts out).
      video: { mode: process.env.WEBSHIP_VIDEO || 'off', dir: './videos', size: { width: 1280, height: 720 }, filenamePattern: '{datetime}.{feature_file}.{scenario}.{status}.{ext}' },
      // JavaScript errors the page raises: 'warn' reports them, 'fail' fails the scenario, 'off' ignores them;
      // @js-fail, @js-warn and @js-off per scenario. This pack's own suite fails on any browser error but the refusals
      // its scenarios load on purpose (IGNORED, above).
      javascript: {
        mode: process.env.WEBSHIP_JS_ERROR_MODE || 'fail',
        levels: ['error'],
        ignore: IGNORED.length ? IGNORED.join('|') : null,
        beforeScenario: false,
        afterScenario: true,
      },
      // The waits webship-js adds around each page, scenario and step (milliseconds). The steps of this pack wait on
      // the app itself (the page that answers a form).
      minWaitTime: {
        page: 0,
        before_scenario: 0,
        after_scenario: 0,
        before_step: 0,
        after_step: 0,
      },
      selectors: {
        css: {},
        xpath: {},
        filesPath: './tests/selectors/',
        files: [],
        offset: 60,
        breakpoints: {
          xs:   { width: 375,  height: 667  },
          sm:   { width: 576,  height: 800  },
          md:   { width: 768,  height: 1024 },
          lg:   { width: 992,  height: 768  },
          xl:   { width: 1200, height: 900, default: true },
          xxl:  { width: 1400, height: 900  },
          xxxl: { width: 1920, height: 1080 },
        },
      },
      screenshot: {
        dir: './screenshots',
        purge: false,
        onFailed: true,
        onEveryStep: false,
        alwaysFullscreen: false,
        failedPrefix: 'failed_',
        filenamePattern: '{datetime}.{feature_file}.feature_{step_line}.{ext}',
        filenamePatternFailed: '{failed_prefix}{datetime}.{feature_file}.feature_{step_line}.{ext}',
        infoTypes: '',
      },
    },
  },
};
