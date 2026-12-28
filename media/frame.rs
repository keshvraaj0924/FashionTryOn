//! One instance per camera. Fixed work and storage, no allocator.
#![no_std]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}
const N: usize = 160 * 90;
static mut FRAME: [u8; 4 * N] = [0; 4 * N];
static mut PREV: [u8; N] = [0; N];
#[no_mangle]
pub extern "C" fn pixels() -> *mut u8 {
    core::ptr::addr_of_mut!(FRAME).cast()
}
/// Mean Rec.601 luma in low byte and mean absolute change in high byte.
#[no_mangle]
pub extern "C" fn analyze() -> u32 {
    let (mut light, mut delta) = (0u32, 0u32);
    // Private, single-threaded Wasm memory. No calls out during analysis.
    unsafe {
        for i in 0..N {
            let j = i * 4;
            let y = ((77 * FRAME[j] as u32 + 150 * FRAME[j + 1] as u32 + 29 * FRAME[j + 2] as u32)
                >> 8) as u8;
            light += y as u32;
            delta += y.abs_diff(PREV[i]) as u32;
            PREV[i] = y;
        }
    }
    light / N as u32 | ((delta / N as u32) << 8)
}
