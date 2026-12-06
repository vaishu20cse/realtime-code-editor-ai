FROM node:20-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY client/package.json client/package.json
COPY server/package.json server/package.json
RUN npm install
COPY client client
RUN npm run build -w client

FROM node:20-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 g++ default-jdk-headless && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY --from=build /app/client/dist ./client/dist
ENV NODE_ENV=production PORT=3001
EXPOSE 3001
CMD ["npm", "run", "start", "-w", "server"]
