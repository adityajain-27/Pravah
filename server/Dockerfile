FROM node:22-alpine

RUN apk add --no-cache openssl

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src

RUN npx prisma generate --schema=src/prisma/schema.prisma

EXPOSE 8000

CMD ["node", "src/server.js"]
