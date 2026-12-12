FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN npm ci --workspace=@seatline/frontend
RUN npm run build --workspace=@seatline/frontend

FROM nginx:1.28-alpine AS runtime
COPY infra/docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/services/frontend/dist /usr/share/nginx/html
EXPOSE 8080
