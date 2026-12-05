package services

import (
	"context"
	"errors"
	"net/mail"
	"strings"
	"time"

	"livepulse/internal/models"
	"livepulse/internal/repositories"

	"github.com/golang-jwt/jwt/v5"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"golang.org/x/crypto/bcrypt"
)

var (
	ErrInvalidHostName        = errors.New("name must be between 2 and 60 characters")
	ErrInvalidHostEmail       = errors.New("valid email is required")
	ErrInvalidHostPassword    = errors.New("password must be between 8 and 72 characters")
	ErrEmailAlreadyRegistered = errors.New("email is already registered")
	ErrInvalidCredentials     = errors.New("invalid email or password")
	ErrAuthNotConfigured      = errors.New("authentication is not configured")
)

const (
	hostTokenDuration = 24 * time.Hour
)

type HostClaims struct {
	Email string `json:"email"`
	Name  string `json:"name"`
	jwt.RegisteredClaims
}

type AuthService struct {
	hostRepository *repositories.HostRepository
	jwtSecret      []byte
}

type AuthResponse struct {
	Host  *models.Host `json:"host"`
	Token string       `json:"token"`
}

// NewAuthService creates the authentication service.
func NewAuthService(
	hostRepository *repositories.HostRepository,
	jwtSecret string,
) *AuthService {
	return &AuthService{
		hostRepository: hostRepository,
		jwtSecret:      []byte(jwtSecret),
	}
}

// Signup registers a new host.
func (s *AuthService) Signup(
	ctx context.Context,
	name string,
	email string,
	password string,
) (*AuthResponse, error) {

	if len(s.jwtSecret) < 32 {
		return nil, ErrAuthNotConfigured
	}

	name = strings.TrimSpace(name)
	email = strings.ToLower(strings.TrimSpace(email))

	if len([]rune(name)) < 2 || len([]rune(name)) > 60 {
		return nil, ErrInvalidHostName
	}

	parsedEmail, err := mail.ParseAddress(email)
	if err != nil || parsedEmail.Address != email {
		return nil, ErrInvalidHostEmail
	}

	if len(password) < 8 || len(password) > 72 {
		return nil, ErrInvalidHostPassword
	}

	existingHost, err := s.hostRepository.FindByEmail(ctx, email)
	if err != nil {
		return nil, err
	}

	if existingHost != nil {
		return nil, ErrEmailAlreadyRegistered
	}

	hashedPassword, err := bcrypt.GenerateFromPassword(
		[]byte(password),
		bcrypt.DefaultCost,
	)
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()

	host := &models.Host{
		Name:         name,
		Email:        email,
		PasswordHash: string(hashedPassword),
		CreatedAt:    now,
		UpdatedAt:    now,
	}

	if err := s.hostRepository.Create(ctx, host); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return nil, ErrEmailAlreadyRegistered
		}
		return nil, err
	}

	token, err := s.generateToken(host)
	if err != nil {
		return nil, err
	}

	return &AuthResponse{
		Host:  host,
		Token: token,
	}, nil
}

// Login authenticates an existing host.
func (s *AuthService) Login(
	ctx context.Context,
	email string,
	password string,
) (*AuthResponse, error) {

	if len(s.jwtSecret) < 32 {
		return nil, ErrAuthNotConfigured
	}

	email = strings.ToLower(strings.TrimSpace(email))

	if email == "" || password == "" {
		return nil, ErrInvalidCredentials
	}

	host, err := s.hostRepository.FindByEmail(ctx, email)
	if err != nil {
		return nil, err
	}

	if host == nil {
		return nil, ErrInvalidCredentials
	}

	err = bcrypt.CompareHashAndPassword(
		[]byte(host.PasswordHash),
		[]byte(password),
	)

	if err != nil {
		return nil, ErrInvalidCredentials
	}

	token, err := s.generateToken(host)
	if err != nil {
		return nil, err
	}

	return &AuthResponse{
		Host:  host,
		Token: token,
	}, nil
}

// generateToken creates a signed JWT for the authenticated host.
func (s *AuthService) generateToken(
	host *models.Host,
) (string, error) {

	if host == nil || host.ID.IsZero() {
		return "", errors.New("invalid host account")
	}

	now := time.Now().UTC()
	expiresAt := now.Add(hostTokenDuration)

	claims := HostClaims{
		Email: host.Email,
		Name:  host.Name,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   host.ID.Hex(),
			IssuedAt:  jwt.NewNumericDate(now),
			NotBefore: jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
		},
	}

	token := jwt.NewWithClaims(
		jwt.SigningMethodHS256,
		claims,
	)

	return token.SignedString(s.jwtSecret)
}

// ValidateToken verifies a host JWT.
func (s *AuthService) ValidateToken(
	tokenString string,
) (*HostClaims, error) {

	if len(s.jwtSecret) < 32 {
		return nil, ErrAuthNotConfigured
	}

	claims := &HostClaims{}

	token, err := jwt.ParseWithClaims(
		tokenString,
		claims,
		func(token *jwt.Token) (interface{}, error) {
			if token.Method != jwt.SigningMethodHS256 {
				return nil, errors.New("unexpected signing method")
			}
			return s.jwtSecret, nil
		},
		jwt.WithValidMethods([]string{"HS256"}),
		jwt.WithExpirationRequired(),
	)

	if err != nil || !token.Valid {
		return nil, ErrInvalidCredentials
	}

	return claims, nil
}
