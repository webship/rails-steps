#!/usr/bin/env bash
# The demo app, made at build time (nothing of it ships): `rails new`, a scaffold of notes, Rails' own authentication
# generator, then a few additions of ours, each said below. Run in the official Ruby image, in an empty folder.
#   bash rails-demo-app.sh <rails version> [<app folder name>]
#
# What it reads at its start, from the environment (never a command line):
#   SECRET_KEY_BASE_FILE   a file (0600) holding secret_key_base
#   APP_HOST, APP_PROTOCOL the address it is served at (the mail's links; the hosts it answers)
#   SMTP_HOST, SMTP_PORT   the mail catcher its mail goes to
set -euo pipefail
RAILS_VERSION="$1" ; APP="${2:-notes}"

gem list -i rails -v "${RAILS_VERSION}" > /dev/null || gem install rails -v "${RAILS_VERSION}" --no-document
rails "_${RAILS_VERSION}_" new "${APP}" --database=sqlite3 --skip-kamal --skip-thruster --skip-docker --skip-git \
  --skip-ci --skip-rubocop --skip-brakeman --quiet
cd "${APP}"
bin/rails generate scaffold Note title:string body:text --quiet
bin/rails generate authentication --quiet

ruby - <<'RUBY'
def edit(path)
  text = File.read(path)
  changed = yield(text.dup)
  raise "#{path}: nothing changed" if changed == text
  File.write(path, changed)
end

# The page after signing in: the generator sends a person to root_url, which `rails new` has none of.
edit("config/routes.rb") { |t| t.sub(/^Rails\.application\.routes\.draw do\n/) { |m| m + "  root \"notes#index\"\n" } }

# A note needs a title.
edit("app/models/note.rb") { |t| t.sub(/^class Note < ApplicationRecord\n/) { |m| m + "  validates :title, presence: true\n" } }

# Signing out: the generator has the route (DELETE /session) and no control for it.
edit("app/views/layouts/application.html.erb") do |t|
  t.sub(/^(\s*)<%= yield %>/) { "#{$1}<% if authenticated? %><%= button_to \"Sign out\", session_path, method: :delete %><% end %>\n#{$1}<%= yield %>" }
end

# The generator's rate limits (10 sign-ins, 10 reset requests in 3 minutes, per address) from the environment, 10 by
# default: a suite signs in more often than a person (SIGN_IN_RATE_LIMIT, set by the demo and the plugin's testing).
# (Rails 8.0's PasswordsController has no rate limit of its own: only the sessions' is required.)
edit("app/controllers/sessions_controller.rb") { |t| t.gsub(/rate_limit to: 10,/, 'rate_limit to: ENV.fetch("SIGN_IN_RATE_LIMIT", "10").to_i,') }
passwords = File.read("app/controllers/passwords_controller.rb")
if passwords.include?("rate_limit to: 10,")
  edit("app/controllers/passwords_controller.rb") { |t| t.gsub(/rate_limit to: 10,/, 'rate_limit to: ENV.fetch("SIGN_IN_RATE_LIMIT", "10").to_i,') }
end

# Destroying asks first (Turbo's confirm: the browser's own dialog).
edit("app/views/notes/show.html.erb") do |t|
  t.sub(/<%= button_to "Destroy this note", @note, method: :delete %>/,
        '<%= button_to "Destroy this note", @note, method: :delete, form: { data: { turbo_confirm: "Destroy this note?" } } %>')
end

# Where it is served, its mail and its secret, from the environment, in every environment.
File.write("config/initializers/webship_demo.rb", <<~INIT)
  # The demo app's additions (rails-demo-app.sh), read from the environment at its start.

  # Secure on the cookies of a secure request only (what ActionDispatch::SSL does for cookies, without its redirect).
  class SecureCookiesOnHttps
    def initialize(app)
      @app = app
    end

    def call(env)
      status, headers, body = @app.call(env)
      if ActionDispatch::Request.new(env).ssl? && (cookies = headers["set-cookie"])
        list = cookies.is_a?(Array) ? cookies : cookies.split("\\n")
        headers["set-cookie"] = list.map { |c| c.match?(/;\\s*secure\\s*(;|$)/i) ? c : "\#{c}; secure" }
      end
      [status, headers, body]
    end
  end

  Rails.application.configure do
    host = ENV["APP_HOST"].presence
    protocol = ENV.fetch("APP_PROTOCOL", "http")
    # The hosts it answers: its address, and this machine's own.
    config.hosts.concat([host, "localhost", "127.0.0.1"].compact) if host

    # The links in its mail point at its address.
    config.action_mailer.default_url_options = { host: host || "localhost", protocol: protocol }
    if ENV["SMTP_HOST"].present?
      config.action_mailer.delivery_method = :smtp
      config.action_mailer.smtp_settings = { address: ENV["SMTP_HOST"], port: ENV.fetch("SMTP_PORT", "1025").to_i }
      config.action_mailer.perform_deliveries = true
      config.action_mailer.raise_delivery_errors = true
    end

    # Cookies carry Secure on https (a TLS proxy's X-Forwarded-Proto counts, from a trusted proxy) and stay plain on
    # http, where a Secure cookie would never come back. Not force_ssl: it redirects to https, and makes the session
    # cookie Secure on every request, so a plain-http port would keep no session.
    config.force_ssl = false
    config.assume_ssl = false
    config.middleware.insert_before ActionDispatch::Cookies, SecureCookiesOnHttps

    # secret_key_base from a file only its user can read, never from a command line.
    if ENV["SECRET_KEY_BASE_FILE"].present?
      config.secret_key_base = File.read(ENV["SECRET_KEY_BASE_FILE"]).strip
    end
  end
INIT

# Three notes of ours, made up for the demo.
File.write("db/seeds.rb", <<~SEEDS)
  # Made-up notes of the demo (rails-demo-app.sh).
  [
    ["The harbour walk", "Morning light on the water, and a note to come back at dusk."],
    ["The lighthouse steps", "Ninety-one steps, counted twice on the way down."],
    ["The market list", "Bread, pears, a jar of honey, and string for the parcels."],
  ].each { |title, body| Note.find_or_create_by!(title: title) { |n| n.body = body } }
SEEDS
RUBY

# Rails 8's production settings would redirect every request to https and send HSTS: the initializer above says it
# for every environment, so the lines of production.rb that say otherwise go.
sed -i -E 's/^(\s*config\.(assume_ssl|force_ssl) = true)/# \1  (rails-demo-app.sh: see config\/initializers\/webship_demo.rb)/' config/environments/production.rb
bin/rails db:prepare > /dev/null
bin/rails db:seed
echo "The demo app ${APP}: Rails $(bin/rails -v | awk '{print $2}') on Ruby $(ruby -e 'print RUBY_VERSION')."
