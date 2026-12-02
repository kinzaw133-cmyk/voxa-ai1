import Swal from "sweetalert2";

export const PastelSwal = Swal.mixin({
    background: "rgba(255, 255, 255, 0.95)",
    color: "#3b0764",
    confirmButtonColor: "#7c3aed",
    cancelButtonColor: "#c084fc",
    backdrop: "rgba(91, 33, 182, 0.2)",
});

export const Toast = Swal.mixin({
    toast: true,
    position: "top-end",
    showConfirmButton: false,
    timer: 2400,
    timerProgressBar: true,
    background: "rgba(255, 255, 255, 0.95)",
    color: "#3b0764",
});
