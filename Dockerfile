FROM python:3.15.0-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install -r requirements.txt

COPY . .

VOLUME /app/data

EXPOSE 8050

CMD ["waitress-serve", "--host=0.0.0.0", "--port=8050", "app:app"]



# Build and run (the data volume keeps the database and users between runs):
#   docker build -t carrier-performance-dashboard .
#   docker run -d -p 8080:8050 --env-file .env -v dashboard-data:/app/data carrier-performance-dashboard
