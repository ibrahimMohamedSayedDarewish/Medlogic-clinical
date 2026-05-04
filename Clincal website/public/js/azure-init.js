/* js/azure-init.js */
// This file will replace firebase-init.js once Azure is configured

// 1. MSAL Configuration (Azure AD B2C)
// You will need to install @azure/msal-browser via npm or include it via CDN
// e.g. <script type="text/javascript" src="https://alcdn.msauth.net/browser/2.30.0/js/msal-browser.min.js"></script>

const msalConfig = {
    auth: {
        clientId: "YOUR_AZURE_B2C_CLIENT_ID", // e.g., "11111111-1111-1111-1111-111111111111"
        authority: "https://YOUR_TENANT_NAME.b2clogin.com/YOUR_TENANT_NAME.onmicrosoft.com/B2C_1_sign_up_in", // Replace with your tenant and user flow
        knownAuthorities: ["YOUR_TENANT_NAME.b2clogin.com"],
        redirectUri: window.location.origin, // Usually the current domain
    },
    cache: {
        cacheLocation: "sessionStorage", // or "localStorage"
        storeAuthStateInCookie: false,
    }
};

// 2. Initialize MSAL
// Uncomment once MSAL is loaded:
// const msalInstance = new msal.PublicClientApplication(msalConfig);

// 3. Azure Cosmos DB Data API Endpoint (via Azure Static Web Apps or Azure Functions)
const apiConfig = {
    baseUrl: "/api", // If using Azure Functions or Data API Builder in Static Web Apps
    // Example: fetching lectures -> fetch(`${apiConfig.baseUrl}/lectures`)
};

// 4. Stable id from question stem (Migrated from legacy MedLogic)
export function generateQuestionHash(str) {
    const s = String(str || '');
    let hash = 0;
    if (s.length === 0) return 'q_0';
    for (let i = 0; i < s.length; i++) {
        const char = s.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return 'q_' + Math.abs(hash).toString();
}

// 5. Export for use in other files
export { /* msalInstance, */ apiConfig };
