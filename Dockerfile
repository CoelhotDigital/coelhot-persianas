FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/app/data PORT=3000
COPY package.json server.js ./
COPY public ./public
COPY data ./seed
# biblioteca das animações Lottie servida pelo próprio site (sem depender de CDN)
RUN wget -q -O public/vendor/lottie_light.min.js https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie_light.min.js || rm -f public/vendor/lottie_light.min.js
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
# na primeira execução copia os dados iniciais (produtos) para o volume
CMD ["sh", "-c", "mkdir -p /app/data; for f in /app/seed/*.json; do [ -f /app/data/$(basename $f) ] || cp $f /app/data/; done; exec node server.js"]
