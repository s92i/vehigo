import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: "user" | "partner" | "admin";
  partnerOnboardingSteps: number;
  partnerStatus: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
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
    advancePartnerOnboarding: (state, action: PayloadAction<number>) => {
      if (state.userData) {
        state.userData.partnerOnboardingSteps = Math.max(
          state.userData.partnerOnboardingSteps,
          action.payload,
        );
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
  },
});

export const {
  advancePartnerOnboarding,
  setPartnerReviewState,
  setUserData,
} = userSlice.actions;

export default userSlice.reducer;
