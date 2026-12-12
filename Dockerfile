FROM node:20-alpine

RUN apk add --no-cache ffmpeg

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 3001
ENV API_PORT=3001
ENV VITE_JELLYFIN_URL=http://192.168.1.5:8096

CMD ["npm", "start"]
