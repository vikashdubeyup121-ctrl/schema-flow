# Image Upload and Serving Implementation Plan

## Overview
This document outlines the implementation plan for handling image uploads and serving images using Cloudinary. To ensure high performance and minimize server load, we will use signed URLs for direct client-to-Cloudinary uploads and signed delivery URLs for serving images. These APIs are designed for the `hhgoa` project, requiring rate limiting but no authentication.

## Architecture Decisions
1. **Service Provider**: Cloudinary.
2. **Upload Strategy**: Direct upload from the client using a Backend-generated Upload Signature (Signed Upload).
3. **Serving Strategy**: Generate signed delivery URLs on the backend to serve images through Cloudinary's CDN.
4. **Folder Management**: The destination folder will be driven by environment configuration.

## 1. Environment Setup

### Environment Variables
Add the following Cloudinary credentials and configuration to `backend/.env`:
```env
CLOUDINARY_CLOUD_NAME="your-cloud-name"
CLOUDINARY_API_KEY="your-api-key"
CLOUDINARY_API_SECRET="your-api-secret"
CLOUDINARY_FOLDER="hhgoa"
```

### Dependencies
Install the Cloudinary SDK in the backend:
```bash
cd backend
npm install cloudinary
```

## 2. API Design (Backend)

We will create two separate API endpoints in a new or existing image service/controller route (e.g., `/api/v1/images`). Neither endpoint will require authentication.

### API 1: Generate Upload Signature (Upload Image API)
This endpoint will generate the necessary signature for the frontend to upload an image directly to Cloudinary securely.

- **Endpoint**: `GET /api/v1/images/upload-signature`
- **Authentication**: None
- **Rate Limiting**: Strictly applied to prevent abuse (e.g., 5 requests per minute per IP).
- **Response**:
  ```json
  {
    "signature": "generated_signature",
    "timestamp": 1234567890,
    "cloudName": "your-cloud-name",
    "apiKey": "your-api-key",
    "folder": "hhgoa"
  }
  ```
- **Implementation Logic**:
  - Verify rate limit constraints for the requester IP.
  - Generate a Unix timestamp.
  - Read the target folder from the `CLOUDINARY_FOLDER` environment variable.
  - Use `cloudinary.utils.api_sign_request` to sign the parameters (like `timestamp`, `folder`) using the `CLOUDINARY_API_SECRET`.
  - Return the signed parameters to the frontend.

### API 2: Generate Signed Delivery URL (Serve Image API)
Generates a time-limited signed URL to access an image.

- **Endpoint**: `GET /api/v1/images/serve/:publicId`
- **Authentication**: None
- **Rate Limiting**: Applied to prevent abuse (e.g., 60 requests per minute per IP).
- **Request Parameters**: `publicId` (The Cloudinary public ID of the uploaded image).
- **Response**:
  ```json
  {
    "url": "https://res.cloudinary.com/your-cloud-name/image/upload/s--signature--/v1234567890/hhgoa/your-image-id.jpg"
  }
  ```
- **Implementation Logic**:
  - Verify rate limit constraints for the requester IP.
  - Use `cloudinary.url(publicId, { sign_url: true })` to generate a signed delivery URL.
  - Return the URL to the frontend.

## 3. Frontend Integration Plan

### Uploading an Image
1. The user selects an image in the UI.
2. The frontend calls `GET /api/v1/images/upload-signature` to get the credentials.
3. The frontend creates a `FormData` object appending:
   - `file`: the actual image file
   - `api_key`: from the backend
   - `timestamp`: from the backend
   - `signature`: from the backend
   - `folder`: from the backend
4. The frontend makes a direct `POST` request to `https://api.cloudinary.com/v1_1/<cloud_name>/image/upload` with the form data.
5. Cloudinary returns a successful response containing the `public_id` and `secure_url`.
6. The frontend saves or uses the `public_id`.

### Serving an Image
1. When a component needs to render an image securely via a signed URL, it calls `GET /api/v1/images/serve/:publicId`.
2. The backend responds with the signed URL.
3. The frontend uses this URL in the `src` attribute of the `<img>` tag.

## 4. Security Considerations
- **Authentication**: Intentionally omitted per project requirements.
- **Rate Limiting**: Crucial for these public endpoints. Use Fastify's `@fastify/rate-limit` (or equivalent middleware depending on your framework) to strictly limit IP requests.
- **Folder Isolation**: Ensures uploads are securely routed to the correct project folder (`hhgoa`) within the Cloudinary account based on the environment configuration.
