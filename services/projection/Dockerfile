FROM node:22-bookworm-slim AS source
WORKDIR /app
COPY . .

FROM source AS build
RUN npm ci --workspace=@seatline/projection
RUN npm run build --workspace=@seatline/projection

FROM source AS production
RUN npm ci --omit=dev --workspace=@seatline/projection

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/services/projection
ENV NODE_ENV=production
COPY --from=production --chown=node:node /app/node_modules /app/node_modules
COPY --from=build --chown=node:node /app/services/projection/dist ./dist
USER node
CMD ["node", "dist/main.js"]
