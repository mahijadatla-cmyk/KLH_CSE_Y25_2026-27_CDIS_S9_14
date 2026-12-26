# Placement Portal on AWS
CloudFront + S3 (website), Cognito (login), API Gateway + Lambda (backend), DynamoDB (data), S3 (resumes), IAM, CloudWatch Logs, SAM/CloudFormation (IaC).

## Deploy (Windows)
1. Install AWS CLI, AWS SAM CLI and Node.js 24. Run `aws configure`.
2. `powershell -ExecutionPolicy Bypass -File .\deploy.ps1`

## Make an admin
Sign up on the website, then:

    aws cognito-idp admin-add-user-to-group --user-pool-id POOL_ID --username YOUR_EMAIL --group-name admin --region ap-south-1

Log out and log in again.

## Note
Sign-ups are confirmed automatically without email verification (demo only).
