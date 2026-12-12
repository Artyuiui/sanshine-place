FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public public
COPY src src
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production LISTEN_HOST=0.0.0.0 DATA_DIR=/data BACKUP_DIR=/backups PORT=8080 TZ=Asia/Bangkok
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force && mkdir /data /backups && chown node:node /data /backups
COPY server server
COPY scripts scripts
COPY --from=web /app/dist dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=20s --timeout=4s --start-period=5s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/main.mjs"]
