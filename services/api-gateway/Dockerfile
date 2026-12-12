FROM node:22-bookworm-slim AS source
WORKDIR /app
COPY . .

FROM source AS build
RUN npm ci --workspace=@seatline/api-gateway
RUN npm run build --workspace=@seatline/api-gateway

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/services/api-gateway
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/services/api-gateway/dist ./dist
USER node
CMD ["node", "dist/main.js"]
