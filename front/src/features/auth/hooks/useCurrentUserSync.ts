"use client";

import { setUserData } from "@/redux/userSlice";
import axios from "axios";
import { useEffect } from "react";
import { useAppDispatch } from "@/redux/store";

function useCurrentUserSync(enabled: boolean) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!enabled) {
      dispatch(setUserData(null));
      return;
    }

    const controller = new AbortController();

    const getMe = async () => {
      try {
        const { data } = await axios.get("/api/user/me", {
          signal: controller.signal,
        });
        dispatch(setUserData(data));
      } catch (error) {
        if (!axios.isCancel(error)) {
          dispatch(setUserData(null));
        }
      }
    };

    getMe();

    return () => controller.abort();
  }, [dispatch, enabled]);
}

export default useCurrentUserSync;
