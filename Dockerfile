FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/bin ./bin
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/server ./src/server
ENV HOST=0.0.0.0 PORT=8217
EXPOSE 8217
USER node
CMD ["node", "bin/crosspostrophe.mjs"]
