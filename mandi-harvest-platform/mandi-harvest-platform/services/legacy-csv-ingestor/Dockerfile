FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
COPY bff/package.json bff/
COPY event-worker/package.json event-worker/
COPY legacy-csv-ingestor/package.json legacy-csv-ingestor/
RUN npm ci --workspace @mandi/legacy-csv-ingestor --ignore-scripts
WORKDIR /app/legacy-csv-ingestor
COPY legacy-csv-ingestor/ingest.ts legacy-csv-ingestor/tsconfig.json ./
RUN npm run build
USER node
CMD ["node","dist/ingest.js","--daily"]
