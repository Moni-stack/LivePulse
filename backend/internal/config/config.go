package config

import (
	"os"
	"strings"
	"time"
)

type Config struct {
	ServerPort      string
	MongoURI        string
	MongoDatabase   string
	RedisAddress    string
	RedisPassword   string
	RedisDB         int
	RedisTLSEnabled bool
	ConnectTimeout  time.Duration
	AuthSecret      string
}

func Load() *Config {
	return &Config{
		ServerPort:      getEnv("SERVER_PORT", "8080"),
		MongoURI:        getEnv("MONGO_URI", "mongodb://localhost:27017"),
		MongoDatabase:   getEnv("MONGO_DATABASE", "livepulse"),
		RedisAddress:    getEnv("REDIS_ADDRESS", "localhost:6379"),
		RedisPassword:   getEnv("REDIS_PASSWORD", ""),
		RedisDB:         0,
		RedisTLSEnabled: strings.EqualFold(getEnv("REDIS_TLS_ENABLED", "false"), "true"),
		ConnectTimeout:  10 * time.Second,
		AuthSecret:      getEnv("AUTH_SECRET", ""),
	}
}

func getEnv(key, fallback string) string {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	return value
}
