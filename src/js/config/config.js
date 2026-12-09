// Local builds may use localhost or an explicit override. Hosted builds always use Render.
const liveApiBaseUrl = "https://recycleconnect-api-2gmy.onrender.com";
const isLocalDevelopment = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const localApiUrl = isLocalDevelopment
  ? localStorage.getItem("recycleconnect_api_url")
  : "";

window.RECYCLECONNECT_CONFIG = {
  apiBaseUrl: isLocalDevelopment
    ? (window.RECYCLECONNECT_API_URL || localApiUrl || "http://localhost:3000")
    : liveApiBaseUrl,
  googleClientId: "312905596463-gg830gbh7ao5h2lv49ntr4hlodpr2d9h.apps.googleusercontent.com"
};
