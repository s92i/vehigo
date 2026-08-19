import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: "user" | "partner" | "admin";
  partnerOnboardingSteps: number;
  partnerStatus: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  videoKycStatus:
    | "not_required"
    | "pending"
    | "in_progress"
    | "approved"
    | "rejected";
  videoKycRejectionReason: string | null;
  vehicleReviewStatus: "not_submitted" | "pending" | "approved" | "rejected";
  vehicleReviewRejectionReason: string | null;
}

interface UserState {
  userData: UserProfile | null;
}

const initialState: UserState = {
  userData: null,
};

export const userSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    setUserData: (state, action: PayloadAction<UserProfile | null>) => {
      state.userData = action.payload;
    },
    setPartnerOnboardingStep: (state, action: PayloadAction<number>) => {
      if (state.userData) {
        state.userData.partnerOnboardingSteps = action.payload;
      }
    },
    startPartnerOnboarding: (state, action: PayloadAction<number>) => {
      if (state.userData) {
        state.userData.role = "partner";
        state.userData.partnerOnboardingSteps = action.payload;
      }
    },
    setPartnerReviewState: (
      state,
      action: PayloadAction<{
        partnerStatus: UserProfile["partnerStatus"];
        rejectionReason: string | null;
      }>,
    ) => {
      if (state.userData) {
        state.userData.partnerStatus = action.payload.partnerStatus;
        state.userData.rejectionReason = action.payload.rejectionReason;
      }
    },
    setVehicleReviewState: (
      state,
      action: PayloadAction<{
        status: UserProfile["vehicleReviewStatus"];
        rejectionReason: string | null;
      }>,
    ) => {
      if (state.userData) {
        state.userData.vehicleReviewStatus = action.payload.status;
        state.userData.vehicleReviewRejectionReason =
          action.payload.rejectionReason;
      }
    },
  },
});

export const {
  setPartnerOnboardingStep,
  setPartnerReviewState,
  setUserData,
  setVehicleReviewState,
  startPartnerOnboarding,
} = userSlice.actions;

export default userSlice.reducer;
