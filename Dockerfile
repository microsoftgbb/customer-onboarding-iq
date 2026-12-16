# syntax=docker/dockerfile:1
# The GWM walkthrough for Azure Container Apps. The build stage builds the React app and bundles the Node.js server
# into one module; the runtime stage runs that bundle on a distroless, non-root Node.js image without a shell,
# package manager or node_modules, so it starts in well under a second. deploy.py builds it with ACR Tasks.
FROM node:24-alpine AS build
# Optional npm mirror for networks that block registry.npmjs.org; npm routes the lockfile's URLs through it.
ARG NPM_REGISTRY=""
WORKDIR /src
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY app2/package.json app2/
RUN npm ci --no-audit --no-fund ${NPM_REGISTRY:+--registry=$NPM_REGISTRY}
COPY index.html ./
COPY app/ app/
COPY scenario/data/case-records/ scenario/data/case-records/
RUN npm run build

FROM gcr.io/distroless/nodejs24-debian13:nonroot
WORKDIR /srv
ENV NODE_ENV=production \
    PORT=8080
COPY --from=build /src/app/dist app/dist
COPY --from=build /src/app/dist-server app/dist-server
EXPOSE 8080
CMD ["app/dist-server/main.mjs"]
