FROM node:22-alpine

WORKDIR /app

COPY package*.json ./

RUN npm config set registry https://package-mirror.liara.ir/repository/npm/ --global

RUN npm ci || \
    (echo "=== Runflare mirror failed, falling back to npmjs ===" && \
     npm config set registry https://registry.npmjs.org/ && \
     npm ci)

COPY . .

RUN npm run build

RUN npm prune --omit=dev --no-audit --no-fund

EXPOSE 2004

CMD ["node", "dist/server.js"]
