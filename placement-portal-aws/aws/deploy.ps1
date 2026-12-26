$region = "ap-south-1"
$stack = "placement-portal"
sam build
if ($LASTEXITCODE) { exit 1 }
sam deploy --stack-name $stack --region $region --resolve-s3 --capabilities CAPABILITY_IAM --no-confirm-changeset --no-fail-on-empty-changeset
if ($LASTEXITCODE) { exit 1 }
$o = @{}
(aws cloudformation describe-stacks --stack-name $stack --region $region --query "Stacks[0].Outputs" --output json | ConvertFrom-Json) | ForEach-Object { $o[$_.OutputKey] = $_.OutputValue }
Set-Content frontend\config.js "window.CFG={api:'$($o.ApiUrl)',client:'$($o.ClientId)',region:'$region'}"
aws s3 sync frontend "s3://$($o.SiteBucket)"
Write-Host "Website: $($o.WebsiteUrl)"
Write-Host "User pool id: $($o.PoolId)"
