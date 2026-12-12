FROM node:22-bookworm-slim
WORKDIR /app
COPY infra/cdc/ticketing/connector.template.json ./connector.template.json
COPY infra/docker/connect/register.mjs ./register.mjs
USER node
CMD ["node", "register.mjs"]
