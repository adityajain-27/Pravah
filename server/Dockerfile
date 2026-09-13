FROM node:22-alpine

RUN apk add --no-cache openssl

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src

# ./node_modules/.bin/prisma, NOT `npx prisma` — npx would silently fetch the
# LATEST prisma off the network whenever the local one is missing, which is
# how a `prisma@8.0.0-rc` ended up generating the client for a schema pinned
# to 5.22. `prisma` is a regular dependency (not dev) precisely so it
# survives --omit=dev here and so the CI's `prisma migrate deploy` step,
# which runs this same image, has a pinned CLI too.
RUN ./node_modules/.bin/prisma generate --schema=src/prisma/schema.prisma

EXPOSE 8000

CMD ["node", "src/server.js"]
