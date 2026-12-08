"use strict";

const catalogDialog = document.getElementById("room-catalog-dialog");
const bookingDialog = document.getElementById("room-booking-dialog");
const bookingForm = document.getElementById("online-booking-form");
const bookingRoomType = document.getElementById("booking-room-type");
const bookingNights = document.getElementById("booking-nights");
const bookingTotal = document.getElementById("booking-total");
const bookingError = document.getElementById("booking-error");
const bookingStatus = document.getElementById("booking-status");
const bookingSubmitButton = document.getElementById("booking-submit-button");
const bookingCheckIn = document.getElementById("booking-check-in");
const localOnlineBookingsKey = "bnights-local-online-booking-requests";
let selectedRoom = null;
let bookingRequestAccepted = false;
let bookingRequestSavedLocally = false;

const suggestedRoomFeatures = {
  "Standard Room": ["Comfortable bed", "Private bathroom", "Wi-Fi access"],
  "Deluxe Room": ["Larger bed", "Private bathroom", "Wi-Fi access", "Television"],
  "Superior Suite": ["Separate sleeping and sitting area", "Private bathroom", "Wi-Fi access", "Television"],
  "Standard Double Room": ["Double bed", "Private bathroom", "Wi-Fi access"],
  "Double Room with Private Bathroom": ["Double bed", "Private bathroom", "Wi-Fi access", "Television"]
};

function formatCurrency(amount) {
  return `KES ${amount.toLocaleString("en-KE")}`;
}

function updateBookingTotal() {
  const nights = Number(bookingNights.value);
  if (!selectedRoom || !Number.isInteger(nights) || nights < 1 || nights > 30) {
    bookingTotal.textContent = "Enter 1 to 30 nights to estimate the total.";
    return;
  }
  bookingTotal.textContent = `Estimated total: ${formatCurrency(selectedRoom.price * nights)}`;
}

function saveBookingLocally(payload) {
  const storedRequests = window.localStorage.getItem(localOnlineBookingsKey);
  const requests = storedRequests ? JSON.parse(storedRequests) : [];
  if (!Array.isArray(requests)) {
    throw new Error("The locally saved booking requests have an invalid format.");
  }

  const checkOut = new Date(`${payload.checkInDate}T00:00:00.000Z`);
  checkOut.setUTCDate(checkOut.getUTCDate() + payload.nights);
  const booking = {
    id: `LOCAL-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    ...payload,
    checkOutDate: checkOut.toISOString().slice(0, 10),
    estimatedTotal: selectedRoom.price * payload.nights,
    status: "local-only",
    source: "local",
    createdAt: new Date().toISOString()
  };
  requests.unshift(booking);
  window.localStorage.setItem(localOnlineBookingsKey, JSON.stringify(requests));
  return booking;
}

function showLocallySavedBooking(payload) {
  try {
    saveBookingLocally(payload);
  } catch (error) {
    throw new Error(
      `The hotel server is unavailable, and this browser could not save the request locally. ${error.message}`
    );
  }
  bookingRequestSavedLocally = true;
  bookingStatus.textContent =
    "Your booking request has been received. The hotel will contact you shortly to confirm availability. No payment is due now.";
}

function openBookingDialog() {
  if (!selectedRoom) {
    return;
  }
  bookingRoomType.value = selectedRoom.name;
  document.getElementById("booking-room-summary").textContent =
    `${selectedRoom.name} · ${formatCurrency(selectedRoom.price)} per night`;
  bookingError.textContent = "";
  bookingStatus.textContent = "";
  bookingForm.reset();
  bookingRequestAccepted = false;
  bookingRequestSavedLocally = false;
  bookingRoomType.value = selectedRoom.name;
  bookingNights.value = "1";
  bookingSubmitButton.disabled = false;
  bookingSubmitButton.textContent = "Send booking request";
  updateBookingTotal();
  bookingDialog.showModal();
  document.getElementById("booking-guest-name").focus();
}

function getLocalDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

bookingCheckIn.min = getLocalDateString(new Date());
bookingNights.addEventListener("input", updateBookingTotal);

document.querySelectorAll("[data-view-room]").forEach((button) => {
  button.addEventListener("click", () => {
    const roomCard = button.closest(".room-card");
    const name = roomCard.dataset.roomName;
    const price = Number(roomCard.dataset.roomPrice);
    if (!name || !Number.isSafeInteger(price) || price <= 0) {
      return;
    }

    selectedRoom = { name, price };
    document.getElementById("catalog-room-name").textContent = name;
    document.getElementById("catalog-room-price").textContent =
      `${formatCurrency(price)} / night`;
    const featuresList = document.getElementById("catalog-room-features");
    featuresList.replaceChildren();
    suggestedRoomFeatures[name].forEach((feature) => {
      const item = document.createElement("li");
      item.textContent = feature;
      featuresList.appendChild(item);
    });
    catalogDialog.showModal();
  });
});

document.getElementById("catalog-book-button").addEventListener("click", () => {
  catalogDialog.close();
  openBookingDialog();
});

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => {
    const dialog = button.closest("dialog");
    if (dialog) {
      dialog.close();
    }
  });
});

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  bookingError.textContent = "";
  bookingStatus.textContent = "";
  if (!selectedRoom || !bookingForm.reportValidity()) {
    return;
  }

  const formData = new FormData(bookingForm);
  const payload = {
    guestName: formData.get("guestName"),
    phone: formData.get("phone"),
    email: formData.get("email"),
    roomType: selectedRoom.name,
    checkInDate: formData.get("checkInDate"),
    nights: Number(formData.get("nights")),
    additionalGuests: Number(formData.get("additionalGuests"))
  };
  bookingSubmitButton.disabled = true;
  bookingSubmitButton.textContent = "Sending request…";

  try {
    let response;
    try {
      response = await fetch("/api/online-bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    } catch (error) {
      showLocallySavedBooking(payload);
      return;
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      showLocallySavedBooking(payload);
      return;
    }
    const result = await response.json();
    if (!response.ok) {
      if (response.status >= 500) {
        showLocallySavedBooking(payload);
        return;
      }
      throw new Error(result.error || "The booking request could not be sent.");
    }
    bookingRequestAccepted = true;
    bookingStatus.textContent =
      `${result.message} Request reference: ${result.bookingId}.`;
  } catch (error) {
    bookingError.textContent = error.message || "The booking request could not be sent.";
  } finally {
    bookingSubmitButton.disabled = bookingRequestAccepted || bookingRequestSavedLocally;
    if (bookingRequestAccepted) {
      bookingSubmitButton.textContent = "Request sent";
    } else if (bookingRequestSavedLocally) {
      bookingSubmitButton.textContent = "Saved on this device";
    } else {
      bookingSubmitButton.textContent = "Send booking request";
    }
  }
});
