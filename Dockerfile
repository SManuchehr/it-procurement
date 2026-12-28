# Сборка приложения, затем только готовые файлы за nginx.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginx:1.30-alpine-slim
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY docker/config-local.js /usr/share/nginx/config/local.js
COPY --from=build /app/dist /usr/share/nginx/html
RUN mv /usr/share/nginx/html/config.js /usr/share/nginx/config/shared.js
ENV ITP_DATA=shared NGINX_ENVSUBST_FILTER=^ITP_
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --start-interval=1s CMD wget -qO /dev/null http://127.0.0.1/config.js || exit 1
