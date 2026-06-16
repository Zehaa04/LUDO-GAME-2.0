FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache openssl libc6-compat

COPY package*.json ./
RUN npm install

COPY tsconfig.json ./
COPY prisma ./prisma
RUN npm run prisma:generate
COPY src ./src

EXPOSE 3000

CMD ["sh", "-c", "npm run prisma:migrate:deploy && npm run dev"]
