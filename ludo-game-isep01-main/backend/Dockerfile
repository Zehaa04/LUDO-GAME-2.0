FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache openssl libc6-compat

# Install backend dependencies
COPY backend/package*.json ./
RUN npm install

# Install core dependencies (for ts-node runtime)
COPY core/package*.json /core/
WORKDIR /core
RUN npm install
WORKDIR /app

# Copy source files
COPY backend/tsconfig.json ./tsconfig.json
COPY backend/prisma ./prisma
COPY core /core
COPY backend/src ./src

# Generate Prisma client
RUN npm run prisma:generate

EXPOSE 3000

ENV NODE_PATH=/app/node_modules:/core/node_modules

# Run migrations and start with ts-node (handles TypeScript and path mappings at runtime)
CMD ["sh", "-c", "npm run prisma:migrate:deploy && npx ts-node -r tsconfig-paths/register src/index.ts"]
