param([Parameter(Mandatory)][string]$File)
$ErrorActionPreference = 'Stop'
Invoke-ArtifactSigning `
  -Endpoint 'https://eus.codesigning.azure.net/' `
  -CodeSigningAccountName 'CrystalFlux' `
  -CertificateProfileName 'CrystalFlux' `
  -Files $File `
  -FileDigest SHA256 `
  -TimestampRfc3161 'http://timestamp.acs.microsoft.com' `
  -TimestampDigest SHA256 `
  -ExcludeEnvironmentCredential `
  -ExcludeManagedIdentityCredential
