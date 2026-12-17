
(() => {
  "use strict";

  // Local storage keys
  const PHONE_KEY = "patientPhone";
  const LOCATION_KEY = "ambulance_pickup_location";
  const SUBMITTED_KEY = "ambulance_request_submitted";

  // Vercel backend connected to Neon
  const EMERGENCY_API_URL = "https://fires-dusky.vercel.app//emergency";

  // Mapbox public access token
  const MAPBOX_ACCESS_TOKEN =
    "pk.eyJ1Ijoid2VibGFiczQzMSIsImEiOiJjbXhvMXRra2YwNHM4MnhyNGZta2E2ZDN3In0.-JoA4ll-NxX2yP1rgBIqQQ";

  const COUNTDOWN_DURATION = 30000;

  const $ = id => document.getElementById(id);

  let savedLocation = null;
  let savedPhone = null;
  let patientMap = null;
  let marker = null;
  let countdownEnd = Date.now() + COUNTDOWN_DURATION;
  let countdownTimer = null;
  let busy = false;
  let requestLoading = false;

  function toast(message) {
    const el = $("toast");
    el.textContent = message;
    el.classList.remove("hidden");

    clearTimeout(toast.timer);

    toast.timer = setTimeout(() => {
      el.classList.add("hidden");
    }, 3500);
  }

  function showScreen(name) {
    $("homeScreen").classList.toggle("hidden", name !== "home");
    $("locationScreen").classList.toggle("hidden", name !== "location");

    if (name === "location" && patientMap) {
      setTimeout(() => patientMap.invalidateSize(), 120);
    }
  }

  function setMessage(message, error = "") {
    $("requestMessage").textContent = message;
    $("requestError").textContent = error;
    $("requestError").classList.toggle("hidden", !error);
  }

  // MAPBOX SATELLITE MAP
  function initMap() {
    if (!savedLocation || !window.L) return;

    $("mapPlaceholder").classList.add("hidden");

    if (!patientMap) {
      patientMap = L.map("patientMap", {
        zoomControl: true,
        attributionControl: true
      }).setView(
        [savedLocation.latitude, savedLocation.longitude],
        16
      );

      L.tileLayer(
        `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/tiles/{z}/{x}/{y}?access_token=${MAPBOX_ACCESS_TOKEN}`,
        {
          tileSize: 512,
          zoomOffset: -1,
          maxZoom: 22,
          attribution:
            '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> ' +
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }
      ).addTo(patientMap);

    } else {
      patientMap.setView(
        [savedLocation.latitude, savedLocation.longitude],
        16
      );
    }

    if (marker) {
      marker.remove();
    }

    marker = L.marker([
      savedLocation.latitude,
      savedLocation.longitude
    ])
      .addTo(patientMap)
      .bindPopup("Your pickup location")
      .openPopup();
  }

  function updateCoordinates() {
    if (!savedLocation) return;

    $("latitudeText").textContent =
      `Latitude: ${savedLocation.latitude.toFixed(6)}`;

    $("longitudeText").textContent =
      `Longitude: ${savedLocation.longitude.toFixed(6)}`;

    $("accuracyText").textContent =
      `Accuracy: ${
        savedLocation.accuracy == null
          ? "Unavailable"
          : savedLocation.accuracy.toFixed(1) + " metres"
      }`;

    $("phoneLoaded").classList.toggle("hidden", !savedPhone);
  }

  // THREE-REQUEST CAPACITY REACHED
  function setBusyState() {
    busy = true;

    $("busyCard").classList.remove("hidden");
    $("countdownCard").classList.add("hidden");
    $("statusLoader").classList.add("hidden");

    setMessage(
      "All three emergency request slots are currently occupied. Your request was not submitted."
    );

    toast("Ambulance busy");
  }

  // SUBMIT REQUEST TO VERCEL / NEON
  async function loadAndSubmit() {
    if (requestLoading) return;

    requestLoading = true;

    $("statusLoader").classList.remove("hidden");
    $("mapPlaceholder").classList.remove("hidden");

    try {
      const storedLocation = localStorage.getItem(LOCATION_KEY);
      const storedPhone = localStorage.getItem(PHONE_KEY);
      const submitted = localStorage.getItem(SUBMITTED_KEY);

      if (!storedLocation) {
        throw new Error(
          "No saved pickup location was found. Return home and submit the request again."
        );
      }

      if (!storedPhone) {
        throw new Error(
          "No patient phone number was found. Return home and enter your number again."
        );
      }

      const parsed = JSON.parse(storedLocation);

      if (
        !Number.isFinite(parsed.latitude) ||
        !Number.isFinite(parsed.longitude)
      ) {
        throw new Error("The saved pickup coordinates are invalid.");
      }

      savedLocation = parsed;
      savedPhone = storedPhone;

      updateCoordinates();
      initMap();

      if (submitted === "true") {
        setMessage(
          "Your ambulance request has already been submitted."
        );
        return;
      }

      setMessage("Sending your ambulance request...");

      const response = await fetch(EMERGENCY_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          phone: storedPhone,
          location: `${parsed.latitude},${parsed.longitude}`
        })
      });

      const responseText = await response.text();

      let result = {};

      if (responseText) {
        try {
          result = JSON.parse(responseText);
        } catch {
          result = { message: responseText };
        }
      }

      // The backend should return HTTP 409 when all three slots are occupied.
      if (
        response.status === 409 ||
        result.code === "CAPACITY_REACHED" ||
        result.code === "23514" ||
        result.message?.includes("Ambulance capacity reached")
      ) {
        setBusyState();
        return;
      }

      if (!response.ok) {
        throw new Error(
          result.message ||
          result.error ||
          `Server rejected the request (HTTP ${response.status}).`
        );
      }

      localStorage.setItem(SUBMITTED_KEY, "true");

      setMessage(
        "Your ambulance request was received. Please remain available by phone."
      );

    } catch (error) {
      console.error("EMERGENCY REQUEST ERROR:", error);

      setMessage(
        "Your request could not be confirmed. Contact emergency services directly if help is urgent.",
        error.message || "An unexpected error occurred."
      );

      $("mapPlaceholder").innerHTML =
        "<strong>Location unavailable</strong>";

    } finally {
      requestLoading = false;
      $("statusLoader").classList.add("hidden");
    }
  }

  // COUNTDOWN
  function startCountdown() {
    countdownEnd = Date.now() + COUNTDOWN_DURATION;

    clearInterval(countdownTimer);

    countdownTimer = setInterval(() => {
      const remaining = Math.max(0, countdownEnd - Date.now());

      $("countdownNumber").textContent =
        (remaining / 1000).toFixed(3) + "s";

      if (remaining <= 0) {
        clearInterval(countdownTimer);
      }
    }, 10);
  }

  // REQUEST AMBULANCE
  async function requestAmbulance() {
    const number = $("phoneInput").value.trim();
    const digitCount = number.replace(/\D/g, "").length;

    if (!number) {
      toast("Phone number required: Please enter your contact phone number.");
      return;
    }

    if (digitCount !== 10) {
      toast("Invalid phone number: Please enter a valid 10-digit phone number.");
      return;
    }

    if (!navigator.geolocation) {
      toast("This browser does not support location services.");
      return;
    }

    const button = $("requestButton");

    button.disabled = true;
    $("requestButtonText").textContent = "ACQUIRING LOCATION...";

    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 25000,
          maximumAge: 0
        });
      });

      const coords = position.coords;

      const location = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        timestamp: position.timestamp
      };

      localStorage.setItem(PHONE_KEY, number);
      localStorage.setItem(LOCATION_KEY, JSON.stringify(location));
      localStorage.removeItem(SUBMITTED_KEY);

      $("phoneInput").value = number;

      savedLocation = location;
      savedPhone = number;
      busy = false;

      $("busyCard").classList.add("hidden");
      $("countdownCard").classList.remove("hidden");

      showScreen("location");
      updateCoordinates();
      initMap();
      startCountdown();

      await loadAndSubmit();

    } catch (error) {
      console.error("REQUEST PREPARATION ERROR:", error);

      const msg =
        error.code === 1
          ? "Location permission is required. Please allow location access."
          : error.code === 2
            ? "Unable to determine your location. Check that Location Services are enabled."
            : error.code === 3
              ? "Location request timed out. Please try again."
              : (error.message || "Could not save your phone number and location.");

      toast("Unable to prepare request: " + msg);

    } finally {
      button.disabled = false;
      $("requestButtonText").textContent = "REQUEST AN AMBULANCE";
    }
  }

  // CANCEL REQUEST
  async function abortAmbulanceRequest() {
    if (!savedPhone || !savedLocation) {
      toast(
        "Cannot cancel request: phone number or pickup location is unavailable."
      );
      return;
    }

    if (
      !confirm(
        "Abort ambulance request?\n\n" +
        "Are you sure you want to cancel your ambulance request?"
      )
    ) {
      return;
    }

    setMessage("Sending cancellation request to server...");

    try {
      const response = await fetch(EMERGENCY_API_URL, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          phone: savedPhone,
          location: `${savedLocation.latitude},${savedLocation.longitude}`
        })
      });

      const responseText = await response.text();

      let data = {};

      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          data = { message: responseText };
        }
      }

      if (!response.ok) {
        throw new Error(
          data.message || "The server could not cancel your request."
        );
      }

      localStorage.removeItem(SUBMITTED_KEY);

      setMessage("Your ambulance request has been cancelled.");
      $("requestError").classList.add("hidden");

      toast("The server successfully cancelled your request.");

    } catch (error) {
      console.error("Cancellation error:", error);

      setMessage(
        "The server could not confirm cancellation. Your request may still be active.",
        error.message || "An unexpected error occurred."
      );

      toast("Cancellation failed");
    }
  }

  // EVENT LISTENERS
  $("requestButton").addEventListener("click", requestAmbulance);

  $("abortButton").addEventListener("click", abortAmbulanceRequest);

  $("backHomeButton").addEventListener("click", () => {
    clearInterval(countdownTimer);
    showScreen("home");
  });

})();
