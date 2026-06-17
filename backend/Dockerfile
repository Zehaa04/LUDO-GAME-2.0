FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache openssl libc6-compat

COPY backend/package*.json ./
RUN npm install

COPY backend/tsconfig.json ./tsconfig.json
COPY backend/prisma ./prisma
COPY core /core
RUN npm run prisma:generate
COPY backend/src ./src

EXPOSE 3000

CMD ["sh", "-c", "npm run prisma:migrate:deploy && npm run dev"]
