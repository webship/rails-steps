# The demo of this pack's own suite: the official Ruby image by its digest, the build tools the gems need, and the demo
# app made in the image by demo/rails-demo-app.sh (nothing of it ships in the package).
ARG RUBY_IMAGE
FROM ${RUBY_IMAGE}
ARG RAILS_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends build-essential git libyaml-dev pkg-config \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY rails-demo-app.sh /usr/local/bin/rails-demo-app.sh
RUN bash /usr/local/bin/rails-demo-app.sh "${RAILS_VERSION}" notes
WORKDIR /app/notes
CMD ["bin/rails", "server", "-b", "0.0.0.0", "-p", "3000"]
